import { useSyncExternalStore } from "react";
import type { WordRef } from "../atlas/types";
import type { QuestData, QuestLine, QuestStep, WordOccurrence, WordOccurrencesMap } from "./types";

export type ChunkTone = "coral" | "sky" | "gold" | "mint";

export interface EarTrack {
  lineId: string;
  speakerEn: string;
  speakerZh: string;
  en: string;
  zh: string;
  audioUrl: string | null;
}

export interface EarChunk {
  text: string;
  gloss: string;
  wordId?: string;
  tone: ChunkTone;
}

export interface ConnectedSpeechTip {
  phrase: string;
  note: string;
}

export interface EarLesson {
  id: string;
  epNum?: string;
  titleZh: string;
  hookZh: string;
  questId: string;
  questTitleZh: string;
  stepIndex: number;
  tracks: EarTrack[];
  chunks: EarChunk[];
  grammarNoteZh: string;
  connectedSpeech: ConnectedSpeechTip[];
  transferWordId?: string;
  transferKeyword?: string;
}

const CONNECTED_RULES: Array<{ re: RegExp; phrase: string; note: string }> = [
  { re: /\bgonna\b/i, phrase: "gonna", note: "going to 的高频口语缩读 /ˈɡʌnə/，日常听感极快。" },
  { re: /\bwanna\b/i, phrase: "wanna", note: "want to 的口语缩读 /ˈwɑːnə/，常弱化为轻读音节。" },
  { re: /\bwould you\b/i, phrase: "would you", note: "d + y 同化连读，常听成 /wʊdʒə/。" },
  { re: /\bcould you\b/i, phrase: "could you", note: "d + y 同化连读，常听成 /kʊdʒə/。" },
  { re: /\bdid you\b/i, phrase: "did you", note: "d + y 合并连读，常听成 /dɪdʒə/。" },
  { re: /\bwhat's\b|\bwhatcha\b/i, phrase: "what's / whatcha", note: "what is / what are you 的快速缩读，句首极易滑过。" },
  { re: /\bif i\b/i, phrase: "if I", note: "辅音 f 与元音 I 紧密连读成 /ɪfaɪ/，容易听成一个词。" },
  { re: /\ba little\b/i, phrase: "a little", note: "美式闪音 t 浊化，常听成 /əˈlɪɾəl/。" },
  { re: /\bcut it\b/i, phrase: "cut it", note: "t 夹在两元音间闪音化，连读听感像 /kʌɾɪt/。" },
  { re: /\bdone it\b/i, phrase: "done it", note: "鼻音 n + 元音 i 连读，听感接近 /dʌnɪt/。" },
  { re: /\bdo it\b/i, phrase: "do it", note: "圆唇元音滑向 i，中间带轻微 /w/ 过渡音。" },
  { re: /\bpass them\b|\btake them\b|\bgive them\b/i, phrase: "… + them", note: "口语中 them 的 th 常脱落弱读为 /əm/，与前动词粘在一起。" },
  { re: /\bfor a\b/i, phrase: "for a", note: "r 与弱读 a 连成 /fərə/，重音落在后面的名词上。" },
  { re: /\bkind of\b|\bsort of\b/i, phrase: "kind of / sort of", note: "常弱读为 kinda / sorta，of 中的 f 几乎听不见。" },
  { re: /\bto be honest\b/i, phrase: "to be honest", note: "整串插入语语速极快，honest 的 h 不发音，重音在 on-。" },
  { re: /\bget on\b/i, phrase: "get on", note: "t 闪音连读为 /ɡɛɾɑːn/，常与后面的 the same page 形成完整意群。" },
  { re: /\bmake a\b|\btake a\b/i, phrase: "make a / take a", note: "k 与冠词 a 紧密连读，听感像 /meɪkə/ 或 /teɪkə/。" },
  { re: /\bpitching in\b/i, phrase: "pitching in", note: "动词短语连读，重音落在 pitch- 与介词 in。" },
  { re: /\bcome on\b/i, phrase: "come on", note: "m 与 on 连读为 /kʌmɑːn/，常作催促或感叹语气词。" },
  { re: /\bin small\b|\bin disguise\b/i, phrase: "介词 in 弱读", note: "介词 in 轻读带过，耳朵优先抓后面的重读实词。" },
];

export function detectConnectedSpeech(en: string): ConnectedSpeechTip[] {
  const out: ConnectedSpeechTip[] = [];
  for (const rule of CONNECTED_RULES) {
    if (rule.re.test(en)) {
      out.push({ phrase: rule.phrase, note: rule.note });
      if (out.length >= 3) break;
    }
  }
  return out;
}

/**
 * 10 hand-curated 90-second Ear-Opener episodes pulled verbatim from
 * Genshin Impact Archon Quest official OGG voiceovers.
 */
export const CURATED_EAR_LESSONS: EarLesson[] = [
  {
    id: "ear-01-wound-tight",
    epNum: "01",
    titleZh: "北斗说他「发条拧太紧」？",
    hookZh: "这里的 wound 不是「受伤」，第一遍你听清了哪两个词？",
    questId: "a-step-toward-the-future",
    questTitleZh: "迈向未来的一步",
    stepIndex: 10,
    tracks: [
      {
        lineId: "astf_10_008",
        speakerEn: "Beidou",
        speakerZh: "北斗",
        en: "...Everything alright? You seem wound a little tight.",
        zh: "…没事吧？你看上去有点紧张？",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/2/27/Vo_zdaq7031_53_beidou_04.ogg/revision/latest?cb=20261107191124",
      },
      {
        lineId: "astf_10_009",
        speakerEn: "Gorou",
        speakerZh: "五郎",
        en: "I am, to be honest... I think Her Excellency is really worried about the present crisis.",
        zh: "老实说，确实有点……我看得出来，珊瑚宫大人对眼下的危机非常忧心。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/a/af/Vo_zdaq7031_53_gorou_05.ogg/revision/latest?cb=20261107191135",
      },
    ],
    chunks: [
      { text: "Everything alright", gloss: "一切还好吗", wordId: "everything", tone: "sky" },
      { text: "wound", gloss: "上紧发条（读 /waʊnd/）", wordId: "wound", tone: "coral" },
      { text: "a little tight", gloss: "有点紧绷", wordId: "tight", tone: "gold" },
    ],
    grammarNoteZh:
      "高频听力陷阱：wound 作「伤口」读 /wuːnd/，但这里是动词 wind（上发条）的过去分词，读 /waʊnd/。be wound (a little) tight 形象形容一个人「像上紧发条一样神经紧绷」。",
    connectedSpeech: [
      { phrase: "wound a little", note: "d + a 连读，little 在美式里闪音化为 /ˈlɪɾəl/。" },
      { phrase: "to be honest", note: "五郎答句中的高频口语插入语，快速带过，h 不发音。" },
    ],
    transferWordId: "tight",
    transferKeyword: "tight",
  },
  {
    id: "ear-02-cut-knife",
    epNum: "02",
    titleZh: "紧张到「能用刀切开」的空气",
    hookZh: "恰斯卡嘴里那句一闪而过的 cut it，你听出连读了吗？",
    questId: "a-step-toward-the-future",
    questTitleZh: "迈向未来的一步",
    stepIndex: 7,
    tracks: [
      {
        lineId: "astf_07_001",
        speakerEn: "Chasca",
        speakerZh: "恰斯卡",
        en: "The atmosphere here is so tense, you could cut it with a knife...",
        zh: "真是剑拔弩张的氛围啊。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/b/b0/Vo_zdaq7031_58_chasca_01.ogg/revision/latest?cb=20261107191320",
      },
    ],
    chunks: [
      { text: "atmosphere", gloss: "氛围；气氛", wordId: "atmosphere", tone: "sky" },
      { text: "tense", gloss: "紧张的；剑拔弩张的", wordId: "tense", tone: "coral" },
      { text: "cut it with a knife", gloss: "（气氛凝重到）能用刀切开", wordId: "knife", tone: "gold" },
    ],
    grammarNoteZh:
      "极地道的美式比喻：The tension/atmosphere is so thick/tense you could cut it with a knife，字面是「空气稠得能拿刀切」，中文常译作「剑拔弩张 / 气氛凝固」。",
    connectedSpeech: [
      { phrase: "cut it", note: "t 夹在元音之间闪音化，连读成 /kʌɾɪt/，几乎听不到爆破音 t。" },
      { phrase: "with a", note: "连读成 /wɪðə/，重音稳稳落在末尾的 knife 上。" },
    ],
    transferWordId: "atmosphere",
    transferKeyword: "atmosphere",
  },
  {
    id: "ear-03-first-rodeo",
    epNum: "03",
    titleZh: "玛薇卡「不是头一回骑牛」？",
    hookZh: "rodeo 原意是牛仔竞技，听听恰斯卡怎么夸火神「身经百战」。",
    questId: "a-step-toward-the-future",
    questTitleZh: "迈向未来的一步",
    stepIndex: 7,
    tracks: [
      {
        lineId: "astf_07_009",
        speakerEn: "Chasca",
        speakerZh: "恰斯卡",
        en: "Exactly, so it's not her first rodeo. If she's done it once, she can do it again.",
        zh: "没错，她早就身经百战了。既然以前能做到，这次也一定可以。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/c/ca/Vo_zdaq7031_58_chasca_05.ogg/revision/latest?cb=20261107191328",
      },
    ],
    chunks: [
      { text: "Exactly", gloss: "没错；正是如此", wordId: "exactly", tone: "sky" },
      { text: "not her first rodeo", gloss: "不是头一回了（经验老道）", wordId: "first", tone: "coral" },
      { text: "done it once", gloss: "做到过一次", wordId: "once", tone: "mint" },
    ],
    grammarNoteZh:
      "经典美式口语习语：not one's first rodeo（不是某人第一次参加牛仔竞技），用来形容「早就见过大场面、经验丰富、身经百战」，电影和日常口语出现频率极高。",
    connectedSpeech: [
      { phrase: "done it once", note: "done + it 连读为 /dʌnɪt/，it 的 t 弱化失爆。" },
      { phrase: "do it again", note: "三个词一口气滑过 /duːɪɾəˈɡen/，重音在 again。" },
    ],
    transferWordId: "exactly",
    transferKeyword: "exactly",
  },
  {
    id: "ear-04-sore-eyes",
    epNum: "04",
    titleZh: "为什么说见到你是「眼痛的风景」？",
    hookZh: "夏洛蒂语速超快，听清她怎么用 sight for sore eyes 表达惊喜。",
    questId: "a-step-toward-the-future",
    questTitleZh: "迈向未来的一步",
    stepIndex: 11,
    tracks: [
      {
        lineId: "astf_11_002",
        speakerEn: "Charlotte",
        speakerZh: "夏洛蒂",
        en: "Traveler, Paimon! Boy, are you a sight for sore eyes! Come on, talk to me, I'm losing my mind.",
        zh: "旅行者、派蒙！见到你们真好，快和我说说话，我有点心慌。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/e/ea/Vo_zdaq7031_56_charlotte_01.ogg/revision/latest?cb=20261107191251",
      },
    ],
    chunks: [
      { text: "sight for sore eyes", gloss: "令人欣喜的身影 / 见到你真好", wordId: "sight", tone: "coral" },
      { text: "Come on", gloss: "快来吧", tone: "sky" },
      { text: "losing my mind", gloss: "快疯了 / 心慌得受不了", wordId: "mind", tone: "gold" },
    ],
    grammarNoteZh:
      "倒装感叹句：Boy, are you a sight for sore eyes! 这里的 Boy 不是「男孩」，而是感叹词「天哪/真够…的」；a sight for sore eyes 指「让疲惫双眼一亮的人或物」，即「见到你真是太好了」。",
    connectedSpeech: [
      { phrase: "are you a", note: "三个弱读词快速滑过，重音直接砸在 sight 和 sore eyes 上。" },
      { phrase: "Come on", note: "连读成 /kʌmɑːn/，紧接 talk to me 形成急促的记者口吻。" },
    ],
    transferWordId: "sight",
    transferKeyword: "sight",
  },
  {
    id: "ear-05-blessing-disguise",
    epNum: "05",
    titleZh: "赛诺：生病反而是「伪装的祝福」？",
    hookZh: "雅思阅读与日常双料高频表达，听清赛诺如何安慰安柏。",
    questId: "a-step-toward-the-future",
    questTitleZh: "迈向未来的一步",
    stepIndex: 12,
    tracks: [
      {
        lineId: "astf_12_012",
        speakerEn: "Cyno",
        speakerZh: "赛诺",
        en: "It might be a blessing in disguise, to be honest. A few days of nothing but bed rest is probably exactly what she needs.",
        zh: "感冒或许不是什么坏事，能让她安心地躺下来休息几天。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/c/c3/Vo_zdaq7031_55_cyno_04.ogg/revision/latest?cb=20261107191206",
      },
      {
        lineId: "astf_12_013",
        speakerEn: "Amber",
        speakerZh: "安柏",
        en: "She shouldn't push herself so hard... The same goes for you guys, too! Even with everything that's going on, it's still important to take care of yourself first!",
        zh: "要更加注意身体才行呀…大家也是，虽然发生了很多事情，但也要照顾好自己！",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/e/e2/Vo_zdaq7031_55_ambor_03.ogg/revision/latest?cb=20261107191156",
      },
    ],
    chunks: [
      { text: "blessing in disguise", gloss: "塞翁失马 / 因祸得福", wordId: "disguise", tone: "coral" },
      { text: "nothing but", gloss: "纯粹是；只有", wordId: "nothing", tone: "sky" },
      { text: "bed rest", gloss: "卧床休息", wordId: "rest", tone: "mint" },
    ],
    grammarNoteZh:
      "a blessing in disguise = 表面看是坏事、实则是好事（因祸得福）。另外注意安柏回复里的 The same goes for you guys（你们也一样），也是极实用的日常句型。",
    connectedSpeech: [
      { phrase: "blessing in disguise", note: "blessing 与 in 轻滑连接，重音落在 bless- 与 -guise。" },
      { phrase: "to be honest", note: "放在句尾降调轻读，语气自然诚恳。" },
    ],
    transferWordId: "disguise",
    transferKeyword: "disguise",
  },
  {
    id: "ear-06-words-live-by",
    epNum: "06",
    titleZh: "提纳里超简洁的赞同：四个词搞定",
    hookZh: "短句反而最容易听漏弱读！听清 pass them along 里的 them。",
    questId: "a-step-toward-the-future",
    questTitleZh: "迈向未来的一步",
    stepIndex: 12,
    tracks: [
      {
        lineId: "astf_12_014",
        speakerEn: "Tighnari",
        speakerZh: "提纳里",
        en: "Words to live by. I'll pass them along to Collei.",
        zh: "说得很好，我会帮你转告柯莱。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/e/ea/Vo_zdaq7031_55_tighnari_05.ogg/revision/latest?cb=20261107191235",
      },
    ],
    chunks: [
      { text: "Words to live by", gloss: "金玉良言 / 至理名言", wordId: "live", tone: "coral" },
      { text: "pass them along", gloss: "代为转达 / 传递下去", wordId: "pass", tone: "sky" },
    ],
    grammarNoteZh:
      "Words to live by 原指「值得奉为人生准则的话」，日常口语中常用来称赞对方「说得太有道理了」。pass sth. along to sb. 则是「把话/东西转告、转交给某人」。",
    connectedSpeech: [
      { phrase: "pass them along", note: "them 中的 th 弱读脱落成 /əm/，整组听起来像 /pæsəm əˈlɔːŋ/。" },
      { phrase: "I'll", note: "缩写弱读成极短的 /ɑːl/，几乎贴在 pass 前面。" },
    ],
    transferWordId: "pass",
    transferKeyword: "pass",
  },
  {
    id: "ear-07-sweat-cake",
    epNum: "07",
    titleZh: "夜兰连丢两大习语：小事 & 吃蛋糕",
    hookZh: "sweat 居然作动词？「拥有蛋糕还能吃掉」又是什么意思？",
    questId: "a-step-toward-the-future",
    questTitleZh: "迈向未来的一步",
    stepIndex: 14,
    tracks: [
      {
        lineId: "astf_14_006",
        speakerEn: "Yelan",
        speakerZh: "夜兰",
        en: "Pff, why sweat the small stuff? I'm sure the benevolent and merciful Tsaritsa doesn't hold grudges over little things like that.",
        zh: "呵，有些外物何必强求？相信仁慈的女皇陛下早已忘却这些细枝末节。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/4/48/Vo_zdaq7031_52_yelan_03.ogg/revision/latest?cb=20261107191107",
      },
      {
        lineId: "astf_14_007",
        speakerEn: "Yelan",
        speakerZh: "夜兰",
        en: "Besides, it's not like I got to have my cake and eat it. I'm pretty sure my family heirloom is lying somewhere deep in the vaults of the Northland Bank.",
        zh: "更何况这连赢者通吃都算不上，我家传的宝贝，估计正躺在北国银行的某个保险库呢。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/1/11/Vo_zdaq7031_52_yelan_04.ogg/revision/latest?cb=20261107191110",
      },
    ],
    chunks: [
      { text: "sweat the small stuff", gloss: "为鸡毛蒜皮的小事操心", wordId: "sweat", tone: "coral" },
      { text: "hold grudges", gloss: "记仇；耿耿于怀", wordId: "grudge", tone: "sky" },
      { text: "merciful", gloss: "仁慈的；宽容的", wordId: "merciful", tone: "gold" },
    ],
    grammarNoteZh:
      "一箭双雕：1) don't sweat the small stuff = 别为小事纠结焦虑（sweat 作动词表示「操心」）；2) have one's cake and eat it (too) = 鱼与熊掌兼得 / 既要又要。",
    connectedSpeech: [
      { phrase: "got to have", note: "第二句里 got to 快速连读，重音落在 cake 和 eat 上。" },
      { phrase: "things like that", note: "句尾固定收尾块，整体降调快速滑过。" },
    ],
    transferWordId: "grudge",
    transferKeyword: "grudge",
  },
  {
    id: "ear-08-small-doses",
    epNum: "08",
    titleZh: "希格雯的护士式吐槽：「只能少量接触」",
    hookZh: "doses 原指「药剂剂量」，听听她如何委婉吐槽应付不来。",
    questId: "a-step-toward-the-future",
    questTitleZh: "迈向未来的一步",
    stepIndex: 8,
    tracks: [
      {
        lineId: "astf_08_007",
        speakerEn: "Sigewinne",
        speakerZh: "希格雯",
        en: "Oh... Mm... I know who you mean. I, uh... I can only handle her in small doses...",
        zh: "啊…嗯…原来是那位顾问。我、我有点应付不来她呢。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/6/61/Vo_zdaq7031_57_sigewinne_03.ogg/revision/latest?cb=20261107191319",
      },
    ],
    chunks: [
      { text: "know who you mean", gloss: "知道你说的是谁", tone: "sky" },
      { text: "handle", gloss: "应付；招架", wordId: "handle", tone: "coral" },
      { text: "in small doses", gloss: "只能少量接触（多了吃不消）", wordId: "small", tone: "gold" },
    ],
    grammarNoteZh:
      "极其传神的英式/美式委婉吐槽：can only handle someone in small doses（像吃药一样每次只能接受一点点剂量），完美符合希格雯护士长人设，日常聊到「太热情/太吵让人招架不住的朋友」超好用。",
    connectedSpeech: [
      { phrase: "handle her", note: "her 的 h 弱读脱落，常连读成 /ˈhændələr/。" },
      { phrase: "in small doses", note: "in 轻读，重音放在 small 与 do-ses。" },
    ],
    transferWordId: "handle",
    transferKeyword: "handle",
  },
  {
    id: "ear-09-gonna-breather",
    epNum: "09",
    titleZh: "薇斯纳一口气连飙 4 个超实用口语块",
    hookZh: "gonna、breather、pitching in、conking out——第一遍抓住几个？",
    questId: "like-melting-snow",
    questTitleZh: "如同消融的积雪",
    stepIndex: 5,
    tracks: [
      {
        lineId: "lms_05_017",
        speakerEn: "Vesna",
        speakerZh: "薇斯纳",
        en: "Thanks. I'm gonna take a quick breather... Thanks for pitching in, you've already made a huge difference. With any luck, I'll make it to the end of the day without conking out.",
        zh: "好了，我先休息一会儿…感谢你们过来帮我，没有你们，今天我估计要累晕过去啦。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/1/16/Vo_zdaq7030_9_vesna_11.ogg/revision/latest?cb=20261107194522",
      },
    ],
    chunks: [
      { text: "take a quick breather", gloss: "喘口气 / 歇一小会儿", wordId: "breath", tone: "coral" },
      { text: "pitching in", gloss: "搭把手帮忙", wordId: "pitch", tone: "sky" },
      { text: "made a huge difference", gloss: "帮了大忙 / 起了巨大作用", wordId: "difference", tone: "mint" },
      { text: "conking out", gloss: "累趴下 / 突然断电晕倒", tone: "gold" },
    ],
    grammarNoteZh:
      "日常口语大礼包：take a breather（喘口气歇会）、pitch in（一起出力搭把手）、with any luck（如果运气好的话）、conk out（累到直接倒头睡着/机器罢工）。",
    connectedSpeech: [
      { phrase: "I'm gonna take a", note: "gonna (/ˈɡʌnə/) + take a (/teɪkə/) 全程轻快连滑。" },
      { phrase: "made a huge", note: "made + a 连成 /meɪɾə/，重音砸在 huge difference。" },
    ],
    transferWordId: "difference",
    transferKeyword: "difference",
  },
  {
    id: "ear-10-same-page",
    epNum: "10",
    titleZh: "职场 + 日常必背：达成共识 & 祈祷顺利",
    hookZh: "会议室里怎么用一页纸和交叉手指表达「达成一致」与「但愿顺利」？",
    questId: "a-step-toward-the-future",
    questTitleZh: "迈向未来的一步",
    stepIndex: 11,
    tracks: [
      {
        lineId: "astf_11_012",
        speakerEn: "Charlotte",
        speakerZh: "夏洛蒂",
        en: "*sigh*... I just hope everyone in that meeting is able to get on the same page.",
        zh: "唉……真希望会议室里那些大人物们能顺利达成一致啊。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/c/cd/Vo_zdaq7031_56_charlotte_07.ogg/revision/latest?cb=20261107191302",
      },
      {
        lineId: "astf_11_013",
        speakerEn: "Charlotte",
        speakerZh: "夏洛蒂",
        en: "I saw a lot of grim faces. Doesn't exactly fill me with confidence... Fingers crossed it all goes smoothly.",
        zh: "我看他们每个人都是一副很严肃的样子，实在让人心里没底……但愿一切顺利吧。",
        audioUrl: "https://static.wikia.nocookie.net/gensin-impact/images/a/a1/Vo_zdaq7031_56_charlotte_08.ogg/revision/latest?cb=20261107191303",
      },
    ],
    chunks: [
      { text: "able to", gloss: "能够", wordId: "able", tone: "sky" },
      { text: "get on the same page", gloss: "达成共识 / 步调一致", tone: "coral" },
      { text: "meeting", gloss: "会议", wordId: "meeting", tone: "gold" },
    ],
    grammarNoteZh:
      "get on the same page（翻到同一页 = 达成共识、想法一致）是外企开会与日常沟通超高频短语；第二句的 Fingers crossed（交叉手指 = 祈祷好运）同样极其常用。",
    connectedSpeech: [
      { phrase: "get on", note: "美式闪音 t 浊化，连读成 /ɡɛɾɑːn/。" },
      { phrase: "able to", note: "to 弱读为 /tə/，迅速衔接 get on the same page。" },
    ],
    transferWordId: "meeting",
    transferKeyword: "meeting",
  },
];

const TONE_CYCLE: ChunkTone[] = ["coral", "sky", "gold", "mint"];

/** Build a 5-stage Ear-Opener lesson dynamically from any voiced quest dialogue line. */
export function buildEarLessonFromQuestLine(
  quest: Pick<QuestData, "id" | "titleZh">,
  step: Pick<QuestStep, "index" | "titleZh">,
  line: QuestLine,
  byId: Map<string, WordRef>,
  nextLine?: QuestLine | null,
): EarLesson {
  const tracks: EarTrack[] = [
    {
      lineId: line.id,
      speakerEn: line.speakerEn,
      speakerZh: line.speakerZh,
      en: line.en,
      zh: line.zh,
      audioUrl: line.audioUrl,
    },
  ];
  if (
    nextLine &&
    nextLine.kind === "dialogue" &&
    nextLine.audioUrl &&
    nextLine.en.trim() &&
    nextLine.speakerEn !== line.speakerEn
  ) {
    tracks.push({
      lineId: nextLine.id,
      speakerEn: nextLine.speakerEn,
      speakerZh: nextLine.speakerZh,
      en: nextLine.en,
      zh: nextLine.zh,
      audioUrl: nextLine.audioUrl,
    });
  }

  // Pick up to 3 highest-CEFR unique word matches as interactive reveal chunks
  const uniqueMatches = new Map<string, { surface: string; id: string; cefr: number; start: number }>();
  for (const w of line.words) {
    if (!uniqueMatches.has(w.id)) {
      uniqueMatches.set(w.id, { surface: w.surface, id: w.id, cefr: w.cefr, start: w.start });
    }
  }
  const ranked = [...uniqueMatches.values()]
    .sort((a, b) => b.cefr - a.cefr || a.start - b.start)
    .slice(0, 3)
    .sort((a, b) => a.start - b.start);

  const chunks: EarChunk[] = ranked.map((m, idx) => {
    const ref = byId.get(m.id);
    return {
      text: m.surface,
      gloss: ref?.zh || m.id,
      wordId: m.id,
      tone: TONE_CYCLE[idx % TONE_CYCLE.length],
    };
  });

  const connectedSpeech = detectConnectedSpeech(tracks.map((t) => t.en).join(" "));
  const lead = ranked[0];

  return {
    id: `quest-${line.id}`,
    titleZh: `${line.speakerZh || line.speakerEn} · ${step.titleZh}`,
    hookZh:
      tracks.length > 1
        ? `盲听 ${line.speakerZh || line.speakerEn} 与 ${tracks[1].speakerZh || tracks[1].speakerEn} 的原声对话，第一遍听清了几个关键词？`
        : `先关掉字幕听一遍 ${line.speakerZh || line.speakerEn} 的原声，看看能抓住哪些核心词？`,
    questId: quest.id,
    questTitleZh: quest.titleZh,
    stepIndex: step.index,
    tracks,
    chunks,
    grammarNoteZh:
      chunks.length > 0
        ? `本句包含 ${chunks.length} 个词库核心词（${chunks.map((c) => c.text).join(" / ")}），建议先点词块听清晰示范，再切回 1.0× 原声对比语速与重音。`
        : "先用 0.75× 慢速听清每个音节，再切回 1.0× 原声并关掉字幕做二次验证。",
    connectedSpeech,
    transferWordId: lead?.id,
    transferKeyword: lead?.surface,
  };
}

export interface MaskedSegment {
  text: string;
  chunkIndex: number | null;
}

/** Split an English sentence into plain text and interactive chunk slots (preserving exact casing). */
export function maskSentenceByChunks(en: string, chunks: EarChunk[]): MaskedSegment[] {
  if (!en || !chunks.length) return [{ text: en, chunkIndex: null }];
  const hits: Array<{ start: number; end: number; chunkIndex: number }> = [];
  const lower = en.toLowerCase();

  chunks.forEach((ch, idx) => {
    const needle = ch.text.trim().toLowerCase();
    if (!needle) return;
    let from = 0;
    while (from < lower.length) {
      const pos = lower.indexOf(needle, from);
      if (pos < 0) break;
      const end = pos + needle.length;
      const beforeOk = pos === 0 || !/[a-z0-9]/i.test(lower[pos - 1]);
      const afterOk = end === lower.length || !/[a-z0-9]/i.test(lower[end]);
      const overlaps = hits.some((h) => pos < h.end && end > h.start);
      if (beforeOk && afterOk && !overlaps) {
        hits.push({ start: pos, end, chunkIndex: idx });
        break;
      }
      from = pos + 1;
    }
  });

  if (!hits.length) return [{ text: en, chunkIndex: null }];
  hits.sort((a, b) => a.start - b.start);

  const segs: MaskedSegment[] = [];
  let cursor = 0;
  for (const h of hits) {
    if (h.start > cursor) segs.push({ text: en.slice(cursor, h.start), chunkIndex: null });
    segs.push({ text: en.slice(h.start, h.end), chunkIndex: h.chunkIndex });
    cursor = h.end;
  }
  if (cursor < en.length) segs.push({ text: en.slice(cursor), chunkIndex: null });
  return segs;
}

/** Pick a different voiced Genshin line containing the same word for Stage 5 transfer listening. */
export function pickTransferOccurrence(
  wordId: string | undefined,
  excludeLineIds: string[],
  occurrences: WordOccurrencesMap | null,
): WordOccurrence | null {
  if (!wordId || !occurrences) return null;
  const list = occurrences[wordId];
  if (!list?.length) return null;
  const blocked = new Set(excludeLineIds);
  return (
    list.find((o) => !blocked.has(o.lineId) && !!o.audioUrl && !!o.zh.trim()) ??
    list.find((o) => !blocked.has(o.lineId) && !!o.audioUrl) ??
    null
  );
}

/* ---------- Completed Curated Lessons Persistence ---------- */

const DONE_KEY = "word-atlas:ear-opener-done:v1";

function readDone(): string[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(DONE_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
  } catch {
    return [];
  }
}

let doneList: string[] = readDone();
const doneListeners = new Set<() => void>();

export function markEarLessonDone(id: string) {
  if (doneList.includes(id)) return;
  doneList = [id, ...doneList].slice(0, 200);
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify(doneList));
    } catch {
      /* ignore */
    }
  }
  doneListeners.forEach((l) => l());
}

export function useEarLessonsDone(): string[] {
  return useSyncExternalStore(
    (l) => {
      doneListeners.add(l);
      return () => doneListeners.delete(l);
    },
    () => doneList,
    () => doneList,
  );
}
