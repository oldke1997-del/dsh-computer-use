#!/usr/bin/env python3
"""DSH Computer Use 后台执行服务。

只监听 127.0.0.1 的随机端口，要求每个请求携带 Bearer token。
它只执行"原语"（截屏/鼠标/键盘/窗口枚举），不做任何危险判定——
危险判定与审批完全由 DSH 侧的 TypeScript 工具层负责，本服务是无状态的执行面。

依赖：pyautogui（鼠标键盘）、mss（快速截屏）、Pillow（pyautogui 自动带入）。
窗口枚举/聚焦用 ctypes 调 user32，不引入 pywinauto，减少安装负担。

启动：
    python server.py --token <hex> --state <statefile.json> [--shotdir <dir>]
退出码约定：0 正常退出；2 启动失败（端口/token 缺失等）。
"""
import argparse
import base64
import ctypes
import json
import os
import sys
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

try:
    import pyautogui
    import mss
    from PIL import Image
except ImportError as exc:  # pragma: no cover
    print(json.dumps({"ready": False, "error": f"missing dependency: {exc}"}))
    sys.exit(2)

# ---- DPI 感知：让 mss（物理像素）与 pyautogui（逻辑坐标）对齐 ----
try:
    ctypes.windll.shcore.SetProcessDpiAwareness(2)  # PROCESS_PER_MONITOR_DPI_AWARE
except Exception:
    try:
        ctypes.windll.user32.SetProcessDPIAware()
    except Exception:
        pass

pyautogui.FAILSAFE = False  # 关闭"甩到左上角中断"（审批由 DSH 侧负责）
pyautogui.PAUSE = 0.05      # 每次动作间的小间隔，便于肉眼可追踪

# ---- win32 常量 ----
user32 = ctypes.windll.user32
GW_HWNDNEXT = 2
SW_RESTORE = 9


def _enum_windows():
    """枚举顶层可见窗口，返回 [{hwnd, title, className, pid, visible}]。"""
    windows = []
    EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)

    def cb(hwnd, _):
        if not user32.IsWindowVisible(hwnd):
            return True
        length = user32.GetWindowTextLengthW(hwnd)
        title = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, title, length + 1)
        cls = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(hwnd, cls, 256)
        pid = ctypes.c_ulong()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        windows.append({
            "hwnd": hwnd,
            "title": title.value,
            "className": cls.value,
            "pid": int(pid.value),
            "visible": True,
        })
        return True

    user32.EnumWindows(EnumWindowsProc(cb), 0)
    return windows


def _foreground_window():
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None
    length = user32.GetWindowTextLengthW(hwnd)
    title = ctypes.create_unicode_buffer(length + 1)
    user32.GetWindowTextW(hwnd, title, length + 1)
    cls = ctypes.create_unicode_buffer(256)
    user32.GetClassNameW(hwnd, cls, 256)
    pid = ctypes.c_ulong()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return {"hwnd": hwnd, "title": title.value, "className": cls.value, "pid": int(pid.value)}


def _focus(hwnd):
    """把窗口带到前台。"""
    user32.ShowWindow(hwnd, SW_RESTORE)
    user32.SetForegroundWindow(hwnd)


class Service:
    def __init__(self, token: str, shotdir: str):
        self.token = token
        self.shotdir = shotdir
        os.makedirs(shotdir, exist_ok=True)
        self._shot_seq = 0
        self._sct = mss.MSS()

    # ---- 截屏 ----
    def screenshot(self):
        self._shot_seq += 1
        # mss 抓取主显示器（编号 1）
        mon = self._sct.monitors[1]
        shot = self._sct.grab(mon)
        img = Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
        path = os.path.join(self.shotdir, f"screen_{int(time.time() * 1000)}_{self._shot_seq}.png")
        img.save(path, format="PNG")
        return {"path": path, "width": shot.width, "height": shot.height}

    # ---- 鼠标 ----
    def move(self, x: int, y: int):
        pyautogui.moveTo(x, y)
        return {"x": x, "y": y}

    def click(self, x: int, y: int, button: str = "left", clicks: int = 1, interval: float = 0.0):
        pyautogui.click(x=x, y=y, button=button, clicks=clicks, interval=interval)
        return {"x": x, "y": y, "button": button, "clicks": clicks}

    def scroll(self, amount: int, x=None, y=None):
        if x is not None and y is not None:
            pyautogui.scroll(amount, x=x, y=y)
        else:
            pyautogui.scroll(amount)
        return {"amount": amount, "x": x, "y": y}

    def drag(self, x1, y1, x2, y2, duration=0.5, button="left"):
        pyautogui.moveTo(x1, y1)
        pyautogui.dragTo(x2, y2, duration=duration, button=button)
        return {"from": [x1, y1], "to": [x2, y2], "duration": duration, "button": button}

    # ---- 键盘 ----
    def type_text(self, text: str, interval: float = 0.02):
        pyautogui.typewrite(text, interval=interval)
        return {"text": text}

    def press_keys(self, keys):
        pyautogui.hotkey(*keys)
        return {"keys": keys}

    # ---- 屏幕/光标 ----
    def screen_size(self):
        return {"width": pyautogui.size().width, "height": pyautogui.size().height}

    def cursor_pos(self):
        pos = pyautogui.position()
        return {"x": pos.x, "y": pos.y}

    # ---- 窗口 ----
    def window_list(self):
        return {"windows": _enum_windows()}

    def foreground(self):
        return {"window": _foreground_window()}

    def focus(self, hwnd: int):
        _focus(hwnd)
        return {"hwnd": hwnd}

    def focus_by_title(self, title_substr: str):
        matches = [w for w in _enum_windows() if title_substr.lower() in w["title"].lower()]
        if not matches:
            return {"focused": False, "reason": "no window matches title substring"}
        best = max(matches, key=lambda w: len(w["title"]))
        _focus(best["hwnd"])
        return {"focused": True, "window": best}


class Handler(BaseHTTPRequestHandler):
    service: Service = None  # 由工厂注入
    token: str = ""

    def log_message(self, fmt, *args):  # 静默默认访问日志
        pass

    def _authorized(self):
        auth = self.headers.get("Authorization", "")
        return auth == f"Bearer {self.token}"

    def _send(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        if not raw:
            return {}
        return json.loads(raw.decode("utf-8"))

    def _dispatch(self):
        if not self._authorized():
            self._send(401, {"error": "unauthorized"})
            return
        parsed = urlparse(self.path)
        route = parsed.path.rstrip("/")
        method = self.command
        svc = self.service
        try:
            if method == "GET" and route == "/health":
                return self._send(200, {"ok": True, "time": time.time()})
            if method == "GET" and route == "/screen_size":
                return self._send(200, svc.screen_size())
            if method == "GET" and route == "/cursor":
                return self._send(200, svc.cursor_pos())
            if method == "GET" and route == "/windows":
                return self._send(200, svc.window_list())
            if method == "GET" and route == "/foreground":
                return self._send(200, svc.foreground())
            if method == "POST" and route == "/screenshot":
                return self._send(200, svc.screenshot())
            if method == "POST" and route == "/move":
                body = self._read_json()
                return self._send(200, svc.move(int(body["x"]), int(body["y"])))
            if method == "POST" and route == "/click":
                body = self._read_json()
                return self._send(200, svc.click(
                    int(body["x"]), int(body["y"]),
                    button=body.get("button", "left"),
                    clicks=int(body.get("clicks", 1)),
                    interval=float(body.get("interval", 0.0)),
                ))
            if method == "POST" and route == "/scroll":
                body = self._read_json()
                x = body.get("x")
                y = body.get("y")
                return self._send(200, svc.scroll(int(body["amount"]), x, y))
            if method == "POST" and route == "/drag":
                body = self._read_json()
                return self._send(200, svc.drag(
                    int(body["x1"]), int(body["y1"]), int(body["x2"]), int(body["y2"]),
                    duration=float(body.get("duration", 0.5)),
                    button=body.get("button", "left"),
                ))
            if method == "POST" and route == "/type":
                body = self._read_json()
                return self._send(200, svc.type_text(str(body["text"]), float(body.get("interval", 0.02))))
            if method == "POST" and route == "/press_keys":
                body = self._read_json()
                keys = [str(k) for k in body["keys"]]
                return self._send(200, svc.press_keys(keys))
            if method == "POST" and route == "/focus":
                body = self._read_json()
                return self._send(200, svc.focus(int(body["hwnd"])))
            if method == "POST" and route == "/focus_by_title":
                body = self._read_json()
                return self._send(200, svc.focus_by_title(str(body["title"])))
            return self._send(404, {"error": f"unknown route {method} {route}"})
        except KeyError as exc:
            return self._send(400, {"error": f"missing field: {exc}"})
        except (TypeError, ValueError) as exc:
            return self._send(400, {"error": f"bad argument: {exc}"})
        except Exception as exc:  # noqa: BLE001
            return self._send(500, {"error": f"{type(exc).__name__}: {exc}"})

    do_GET = _dispatch
    do_POST = _dispatch


def make_handler(service, token):
    # 关键：BaseHTTPRequestHandler 在 __init__ 里就同步处理完整个请求，
    # 所以 token/service 必须在构造前绑定为类属性（动态子类），
    # 而不能在构造后再设实例属性（那时代码路径已经跑完 _authorized）。
    class BoundHandler(Handler):
        pass

    BoundHandler.service = service
    BoundHandler.token = token
    return BoundHandler


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--token", required=True)
    ap.add_argument("--state", required=True, help="write {port,pid,ready} here once listening")
    ap.add_argument("--shotdir", required=True)
    args = ap.parse_args()

    shotdir = args.shotdir
    try:
        service = Service(args.token, shotdir)
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(service, args.token))
    except Exception as exc:
        with open(args.state, "w", encoding="utf-8") as f:
            json.dump({"ready": False, "error": f"{type(exc).__name__}: {exc}"}, f)
        print(json.dumps({"ready": False, "error": traceback.format_exc()}))
        sys.exit(2)

    port = server.server_address[1]
    state = {"ready": True, "port": port, "pid": os.getpid(), "shotdir": shotdir}
    with open(args.state, "w", encoding="utf-8") as f:
        json.dump(state, f)
    print(json.dumps(state), flush=True)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        try:
            os.remove(args.state)
        except OSError:
            pass


if __name__ == "__main__":
    main()
