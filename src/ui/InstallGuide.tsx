import { Capacitor } from "@capacitor/core";
import { ArrowUpRight, Download, Share, Smartphone } from "lucide-react";
import { ANDROID_APK_URL, ANDROID_RELEASE_URL } from "../config";
import { Sheet } from "./Sheet";

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function InstallGuideContent({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`install-guide ${compact ? "is-compact" : ""}`}>
      <div className="install-card is-android">
        <div className="install-card-head">
          <div className="install-card-title">
            <Smartphone size={18} />
            <b>Android 安卓客户端</b>
          </div>
          <span className="chip chip-ochre">APK · 约 20 MB</span>
        </div>
        <p className="muted">
          独立全屏沉浸体验，内置 8 幕剧情脚本与「至冬雪夜」等 8 种专注环境声，原生支持剧情跨节跨集无缝连播；词卡插画按需从云端加载并本地缓存。
        </p>
        <ol className="install-steps">
          <li>在安卓手机浏览器点击下方按钮下载 <code>snowbound-words-android.apk</code>。</li>
          <li>点击安装包完成安装（如系统提示「允许安装未知来源应用」，允许本次即可）。</li>
          <li>已有网页学习记录？在「我的 → 导出备份」保存 JSON，到 App 内导入即可同步进度。</li>
        </ol>
        <div className="install-actions">
          <a className="btn btn-primary" href={ANDROID_APK_URL} download="snowbound-words-android.apk" rel="noreferrer">
            <Download size={17} /> 直接下载安卓 APK
          </a>
          <a className="btn btn-ghost" href={ANDROID_RELEASE_URL} target="_blank" rel="noreferrer">
            GitHub 发布页 <ArrowUpRight size={15} />
          </a>
        </div>
      </div>

      <div className="install-card">
        <div className="install-card-head">
          <div className="install-card-title">
            <Share size={17} />
            <b>iPhone / iPad（Safari 添加到主屏幕）</b>
          </div>
          <span className="chip">免安装包 · PWA</span>
        </div>
        <ol className="install-steps">
          <li>使用系统自带 <b>Safari</b> 打开本站。</li>
          <li>轻点底部工具栏的<b>「分享」</b>图标，向下滑动选择<b>「添加到主屏幕」</b>。</li>
          <li>从桌面「雪笺」图标启动即可全屏无地址栏使用，完整支持官方英文原声与灵动岛切歌。</li>
        </ol>
      </div>
    </div>
  );
}

export function InstallGuideSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="下载雪笺客户端与安装指引" wide>
      <div className="install-sheet-head">
        <p className="eyebrow">多端随行 · INSTALL SNOWBOUND WORDS</p>
        <h2 className="display">把雪笺装进手机</h2>
        <p className="muted">无需登录、无广告，随时随地用原神原声与 FSRS 间隔复习沉浸背词。</p>
      </div>
      <InstallGuideContent />
    </Sheet>
  );
}
