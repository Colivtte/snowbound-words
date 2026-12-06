import { ArrowUpRight, Download, Github, Headphones, Heart } from "lucide-react";
import { useAtlas } from "../atlas/context";
import { ANDROID_APK_URL, REPO_URL } from "../config";
import { isNativeApp } from "../ui/InstallGuide";

const BASE = import.meta.env.BASE_URL;

export function About() {
  const atlas = useAtlas();
  return (
    <div className="page about">
      <header className="about-hero">
        <img src={`${BASE}brand/og.webp`} alt="" />
        <div>
          <p className="eyebrow">关于雪笺 · SNOWBOUND WORDS</p>
          <h1 className="display">让每个单词，都有剧情与来处。</h1>
          <p className="lede">
            雪笺（Snowbound Words）是基于开源项目 <b>词光 Word Atlas</b> 二次定制的个人沉浸式英语学习手札。在保留 {atlas.count.toLocaleString()} 个插画词条、3D 词汇星图与 FSRS 间隔复习的基础上，融合了《原神》任务双语剧情阅读、角色英文原声精听、台词点词查卡以及专属「至冬霜雪」视觉主题。
          </p>
          <p className="lede">纯静态本地运行，无广告、无账号、无云端追踪，所有学习进度保存在你的浏览器中并可随时导出备份。</p>
          <div className="about-actions">
            <a className="btn btn-primary" href="#/quests">
              <Headphones size={18} /> 前往剧情精听
            </a>
            {!isNativeApp() && (
              <a className="btn btn-ghost" href={ANDROID_APK_URL} download="snowbound-words-android.apk" rel="noreferrer">
                <Download size={18} /> 下载安卓 APK
              </a>
            )}
            <a className="btn btn-ghost" href={REPO_URL} target="_blank" rel="noreferrer">
              <Github size={18} /> 上游 Word Atlas 仓库
            </a>
          </div>
        </div>
      </header>

      <div className="about-grid">
        <section className="panel">
          <h3 className="eyebrow">开源授权与上游致谢</h3>
          <p className="muted">
            <b>代码与界面底座：</b>基于开源项目{" "}
            <a className="link" href={REPO_URL} target="_blank" rel="noreferrer">
              Word Atlas（词光） <ArrowUpRight size={13} />
            </a>{" "}
            按 <b>MIT License</b> 进行二次开发。本版本在此基础上新增了多任务剧情阅读与原声连播模块、台词与词库双向出处索引、H.z 融合指南针徽记以及「至冬霜雪」主题皮肤。
          </p>
          <p className="muted">
            <b>基础词库、插画与发音：</b>署名 <b>Word Atlas contributors — CC BY 4.0</b>（
            <a className="link" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
              查看授权 <ArrowUpRight size={13} />
            </a>
            ）。本版本对原始词条做了剧情语境关联扩展；基础词条释义、插画与英美朗读均沿用原开源数据集，非官方雅思词表。
          </p>
        </section>

        <section className="panel">
          <h3 className="eyebrow">第三方内容与版权声明</h3>
          <p className="muted">
            <b>游戏素材归属：</b>本站「剧情」模块中涉及的《原神》任务对话文本、角色与地点名称、世界观设定及英文语音配音，其全部版权与知识产权归 <b>米哈游（miHoYo） / HoYoverse</b> 及相关权利人所有。
          </p>
          <p className="muted">
            <b>语料整理来源：</b>英文剧情脚本与语音索引整理自{" "}
            <a className="link" href="https://genshin-impact.fandom.com/" target="_blank" rel="noreferrer">
              Genshin Impact Wiki (Fandom) <ArrowUpRight size={13} />
            </a>
            （文本遵循 CC BY-SA 3.0），中文对照整理自{" "}
            <a className="link" href="https://wiki.biligame.com/ys/" target="_blank" rel="noreferrer">
              原神 BWIKI <ArrowUpRight size={13} />
            </a>
            。
          </p>
          <p className="muted">
            <b>非商业声明：</b>本应用仅作<b>个人外语学习与非商业技术交流</b>使用，与米哈游及任何官方考试机构无隶属或背书关系，亦不含任何付费或商业用途。
          </p>
        </section>

        <section className="panel">
          <h3 className="eyebrow">为什么记得住</h3>
          <ul className="feature-list">
            <li>
              <b>先沉浸。</b>在熟悉的双语剧情与角色原声中理解语境，支持盲听、倍速连播与单句循环。
            </li>
            <li>
              <b>再看见。</b>点击台词中任意高亮词即可弹出插画词卡与英美发音，词卡上也能一键跳回剧情上下文。
            </li>
            <li>
              <b>刚好在快忘时重逢。</b>内置 FSRS 开源记忆算法，可将本节剧情词汇直接送入主动回忆与拼写复习。
            </li>
            <li>
              <b>进度只属于你。</b>无需登录，学习记录和收藏保存在本地浏览器中，支持随时导出和恢复备份。
            </li>
          </ul>
        </section>

        <section className="panel">
          <h3 className="eyebrow">快捷键</h3>
          <dl className="keys">
            <div>
              <dt>
                <kbd>⌘</kbd>
                <kbd>K</kbd> 或 <kbd>/</kbd>
              </dt>
              <dd>搜索任何词</dd>
            </div>
            <div>
              <dt>
                <kbd>1</kbd>–<kbd>4</kbd>
              </dt>
              <dd>复习测验选择答案</dd>
            </div>
            <div>
              <dt>
                <kbd>Enter</kbd>
              </dt>
              <dd>确认 / 继续</dd>
            </div>
            <div>
              <dt>
                <kbd>←</kbd> <kbd>→</kbd>
              </dt>
              <dd>词卡里切换上一个、下一个</dd>
            </div>
            <div>
              <dt>
                <kbd>Esc</kbd>
              </dt>
              <dd>关闭弹窗</dd>
            </div>
          </dl>
        </section>
      </div>
      <p className="colophon">
        <Heart size={14} /> 雪笺 · Snowbound Words — The Observer &amp; The Record-Keeper.
      </p>
    </div>
  );
}
