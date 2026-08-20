/**
 * 设置命名空间：插件自己的 web 可编辑配置段落。
 * host 半边用它注册 settings 段（settings.yaml 里出现 `computer-use:`），
 * web 半边用它绑定设置作用域。单独成模块，避免把 host 实现拖进浏览器 bundle。
 */
export const COMPUTER_USE_SETTINGS_NAMESPACE = 'computer-use';
