import { t } from "./i18n.js";
import { S, ageMonths, babyAgeDays, childOf, routineSteps, stageOf } from "./state.js";
import { extraParts, placeText } from "./intake-lib.js";
import { timingOf, timingText } from "./med-advice.js";
import { fmtU } from "./units.js";
import { $, D, dur, hm, num } from "./util.js";

// Unicode has no diaper emoji (the old 🧷 safety pin read as a paperclip), so the diaper icon is drawn inline: a white diaper with side tapes.
// It is sized in em like the emoji beside it and works wherever an icon is dropped into HTML.
const DIAPER_ICON = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2.8 5.2h18.4v4.6c-1.7.5-3 2.3-3.3 4.4l-.7 4.6H6.8l-.7-4.6c-.3-2.1-1.6-3.9-3.3-4.4z" fill="#fff" stroke="#3E6FA8" stroke-width="1.5" stroke-linejoin="round"/><path d="M2.8 8.2h18.4" stroke="#9CC3EE" stroke-width="1.4"/><rect x="2.8" y="5.2" width="3.4" height="3.2" rx=".8" fill="#6FA8DC"/><rect x="17.8" y="5.2" width="3.4" height="3.2" rx=".8" fill="#6FA8DC"/></svg>`;
/* ============ record types ============
   Labels, placeholders and option values below are the canonical simplified-Chinese strings; the form and
   the summaries translate them for display with t(). Option values are what gets stored, so every device
   in a family keeps the same data no matter which language it shows. */
// Milk options follow the child's age at the time of the record: breast/formula under 1, whole milk
// from 1 (AAP), lower-fat choices from 2. The default remembers the family's last choice for that child.
const MILK_BABY = ["亲喂", "母乳瓶喂", "配方奶", "混合", "吸奶"];
const MILK_1Y = ["全脂牛奶", "亲喂", "配方奶/幼儿奶", "母乳瓶喂", "其他"];
const MILK_2Y = ["全脂牛奶", "2% 低脂", "1% 低脂", "脱脂", "豆奶/植物奶", "亲喂", "其他"];
function milkOpts(m){ const mo = ageMonths(childOf(m), m.ts || Date.now()); return mo == null || mo < 12 ? MILK_BABY : mo < 24 ? MILK_1Y : MILK_2Y; }
function milkDef(m){ const opts = milkOpts(m); const prev = S.entries.filter(e => e.type === "feed" && childOf(e) === childOf(m)).sort((a, b) => b.ts - a.ts)[0]; return prev && opts.includes(prev.method) ? prev.method : opts[0]; }
function milkHint(m){ const mo = ageMonths(childOf(m), m.ts || Date.now()); if (mo == null || mo < 12) return ""; return mo < 24 ? t("AAP：1–2 岁建议全脂牛奶，每天约 2–3 杯（480–720 ml）以内，喝太多会影响吃饭和铁的吸收。") : t("2 岁后可按医生建议换低脂或脱脂奶，每天约 2–2.5 杯（480–600 ml）。"); }
// a sit-down meal (not purée, snack milk or a tasting), where table manners and routine are worth noting
const sitDown = m => ["早餐", "午餐", "晚餐", "加餐"].includes(m.meal);
const TYPES = {
  feed:  { label: "喂奶", icon: "🍼", color: "var(--honey)", fields: [
    { k: "method", label: "方式", type: "seg", opts: milkOpts, def: milkDef, hint: milkHint },
    { k: "left", label: "左侧时长（分钟）", type: "num", show: m => ["亲喂", "混合"].includes(m.method), half: 1 },
    { k: "right", label: "右侧时长（分钟）", type: "num", show: m => ["亲喂", "混合"].includes(m.method), half: 1 },
    { k: "ml", label: "奶量", type: "num", dim: "vol", show: m => m.method !== "亲喂" },
    { k: "note", label: "备注", type: "text", ph: "吐奶、拒奶、含乳情况…" } ] },
  diaper:{ label: "尿布", icon: DIAPER_ICON, color: "var(--sky)", fields: [
    { k: "pee", label: "尿", type: "check", def: true },
    { k: "poop", label: "便", type: "check" },
    { k: "color", label: "大便颜色", type: "seg", opts: ["黄", "绿", "褐", "黑（胎便）", "白/灰白", "带血"], req: true, show: m => m.poop },
    { k: "rash", label: "尿布疹", type: "seg", opts: ["无", "轻微", "中等", "严重"], def: "无" },
    { k: "cream", label: "涂了药膏", type: "check", show: m => !!m.rash && m.rash !== "无" },
    { k: "note", label: "备注", type: "text", ph: "性状：稀、糊状、有奶瓣…" } ] },
  sleep: { label: "睡眠", icon: "🌙", color: "var(--slate)", fields: [
    { k: "end", label: "醒来时间（还在睡就留空）", type: "datetime" },
    { k: "where", label: "在哪儿睡", type: "seg", opts: ["婴儿床", "怀里", "推车/安全座椅", "大床"] },
    { k: "how", label: "怎么入睡", type: "seg", opts: ["自主入睡", "奶睡", "抱睡", "拍睡/摇睡"] },
    { k: "note", label: "备注", type: "text", ph: "夜醒次数、哭闹…" } ] },
  baby:  { label: "宝宝健康", icon: "🌡", color: "var(--rose)", fields: [
    { k: "src", label: "记录来源", type: "seg", opts: ["自己记录", "儿科体检", "看病/急诊"], def: "自己记录" },
    { k: "clinic", label: "医院 / 诊所", type: "text", half: 1, show: m => isVisit(m) },
    { k: "doctor", label: "医生", type: "text", half: 1, ph: "如 Dr. Lee", show: m => isVisit(m) },
    { k: "temp", label: "体温", type: "num", dim: "temp", step: .1 },
    { k: "weight", label: "体重", type: "num", dim: "wbaby", step: .01 },
    { k: "length", label: "身长", type: "num", dim: "len", step: .1, half: 1 },
    { k: "head", label: "头围", type: "num", dim: "len", step: .1, half: 1 },
    // 两岁以后体检单上的：BMI、血压、心率、同龄百分位（只在体检 / 看病时显示；AI 录入也会读）
    { k: "bmi", label: "BMI", type: "num", step: .1, half: 1, show: m => isVisit(m) },
    { k: "pulse", label: "心率（次/分）", type: "num", step: 1, half: 1, show: m => isVisit(m) },
    { k: "bp_sys", label: "血压·高压（mmHg）", type: "num", step: 1, half: 1, show: m => isVisit(m) },
    { k: "bp_dia", label: "血压·低压（mmHg）", type: "num", step: 1, half: 1, show: m => isVisit(m) },
    { k: "wpct", label: "体重百分位（%）", type: "num", step: .1, half: 1, show: m => isVisit(m) },
    { k: "lpct", label: "身高百分位（%）", type: "num", step: .1, half: 1, show: m => isVisit(m) },
    { k: "headpct", label: "头围百分位（%）", type: "num", step: .1, half: 1, show: m => isVisit(m) },
    { k: "bmipct", label: "BMI 百分位（%）", type: "num", step: .1, half: 1, show: m => isVisit(m) },
    { k: "note", label: "症状 / 看诊记录", type: "area", ph: "黄疸、皮疹、咳嗽、医生说了什么…" } ] },
  bmed:  { label: "宝宝用药", icon: "💧", color: "var(--sage)", fields: [
    { k: "cat", label: "类别", type: "seg", opts: ["维生素D", "铁剂", "益生菌", "药物"], def: "维生素D" },
    { k: "name", label: "名称", type: "text" },
    { k: "dose", label: "剂量（按医嘱/说明书）", type: "text" },
    { k: "note", label: "备注", type: "text" } ] },
  vax:   { label: "疫苗接种", icon: "💉", color: "#3F8F8B", fields: [
    { k: "name", label: "疫苗名称", type: "text", list: "vaxlist", ph: "如 乙肝疫苗 HepB" },
    { k: "dose", label: "剂次", type: "seg", opts: ["第1剂", "第2剂", "第3剂", "第4剂", "第5剂", "加强"] },
    { k: "site", label: "接种部位", type: "seg", opts: ["左大腿", "右大腿", "左上臂", "右上臂", "口服"] },
    { k: "clinic", label: "接种机构", type: "text", half: 1 },
    { k: "doctor", label: "医生 / 护士", type: "text", half: 1 },
    { k: "lot", label: "批号（选填）", type: "text", half: 1 },
    { k: "reaction", label: "接种后反应", type: "seg", opts: ["无", "局部红肿", "发热", "哭闹", "其他"] },
    { k: "note", label: "备注", type: "area", ph: "下次接种日期、医生交代的注意事项…" } ] },
  /* ---- 婴儿期起 ---- */
  food:  { label: "饮食", icon: "🥣", color: "#C8743A", fields: [
    { k: "meal", label: "哪一餐", type: "seg", opts: ["辅食", "早餐", "午餐", "晚餐", "加餐", "奶"], def: "辅食" },
    { k: "foods", label: "吃了什么", type: "text", list: "foodlist", ph: "米糊、南瓜泥、鸡蛋…" },
    { k: "amount", label: "吃了多少", type: "seg", opts: ["尝一口", "几口", "一半", "大部分", "吃完"] },
    { k: "called", label: "叫吃饭后", type: "seg", opts: ["马上来", "催了才来", "叫了好几次"], show: sitDown },
    { k: "washed", label: "饭前洗手", type: "check", show: sitDown },
    { k: "minutes", label: "用餐时长（分钟）", type: "num", show: sitDown },
    { k: "focus", label: "吃饭时", type: "seg", opts: ["专心吃", "边吃边玩", "离座走动", "要人追着喂"], show: sitDown },
    { k: "newFood", label: "第一次尝试的新食物", type: "check" },
    { k: "reaction", label: "吃完后的反应", type: "seg", opts: ["无", "皮疹", "呕吐", "腹泻", "拒绝"], def: "无" },
    { k: "note", label: "备注", type: "text", ph: "喜欢 / 不喜欢、呛咳…" } ] },
  /* ---- 习惯：一天里按顺序做的几件事（起床、上厕所、刷牙…），做到一步点一步；步骤清单在「卡片」里按孩子修改 ---- */
  routine: { label: "习惯", icon: "🌅", color: "#5F7F9B", fields: [
    { k: "step", label: "哪一步", type: "seg", opts: m => routineSteps(childOf(m)) },
    { k: "self", label: "不用提醒，自己做到的", type: "check", def: true },
    { k: "note", label: "备注", type: "text" } ] },
  milestone: { label: "里程碑", icon: "⭐", color: "#D98E2B", fields: [
    { k: "cat", label: "类别", type: "seg", opts: ["大运动", "精细动作", "语言", "社交情绪", "认知", "自理"], def: "大运动" },
    { k: "name", label: "做到了什么", type: "text", list: "milestonelist", ph: "翻身、独坐、扶站、第一次叫妈妈…" },
    { k: "note", label: "备注", type: "area", ph: "当时的情形、谁看到的…" } ] },
  /* ---- 幼儿期起 ---- */
  potty: { label: "如厕", icon: "🚽", color: "var(--sky)", fields: [
    { k: "what", label: "内容", type: "seg", opts: ["尿", "便", "尿+便", "坐了没出"], def: "尿" },
    { k: "where", label: "在哪儿", type: "seg", opts: ["小马桶", "马桶", "尿裤里", "裤子湿了"], def: "小马桶" },
    { k: "self", label: "自己提出要去", type: "check" },
    { k: "note", label: "备注", type: "text" } ] },
  /* 夜间干爽（家庭学堂「记一笔」里记，和这里同一份）：早上记昨晚尿没尿。早上 / 中午前记的算前一晚。
     家庭学堂按「连续干爽几晚」给出“可以试试晚上穿内裤”的提示，趋势页对照睡前喝水、入睡时间 */
  night: { label: "夜间干爽", icon: "🩲", color: "#3F8F8B", fields: [
    { k: "result", label: "昨晚", type: "seg", opts: ["干爽", "湿了"], def: "干爽" },
    { k: "wear", label: "穿的", type: "seg", opts: ["拉拉裤", "内裤"], def: "拉拉裤" },
    { k: "drink", label: "睡前 1 小时喝水", type: "seg", opts: ["没喝", "喝了几口", "一杯以上"] },
    { k: "woke", label: "夜里自己醒来去尿", type: "check" },
    { k: "note", label: "备注", type: "text" } ] },
  speech: { label: "语言", icon: "💬", color: "#5B8E5A", fields: [
    { k: "kind", label: "类型", type: "seg", opts: ["新词", "短句", "会指认", "听懂指令", "会问问题"], def: "新词" },
    { k: "words", label: "说了什么", type: "text", ph: "妈妈 / 要抱抱 / 这是什么…" },
    { k: "lang", label: "语言", type: "seg", opts: ["中文", "英文", "其他"] },
    { k: "note", label: "备注", type: "text" } ] },
  activity: { label: "活动", icon: "🎨", color: "#7A6FB5", fields: [
    { k: "kind", label: "活动", type: "seg", opts: ["阅读", "户外", "游戏", "社交", "音乐运动", "幼儿园", "屏幕"], def: "阅读" },
    { k: "minutes", label: "时长（分钟）", type: "num", half: 1 },
    { k: "what", label: "内容", type: "text", half: 1, ph: "书名、公园、和谁一起…" },
    { k: "note", label: "备注", type: "area", ph: "表现、感受…" } ] },
  behavior: { label: "情绪行为", icon: "🙂", color: "var(--rose)", fields: [
    { k: "kind", label: "情况", type: "seg", opts: ["开心", "发脾气", "哭闹", "分离焦虑", "害怕", "打人/咬人", "分享合作"], def: "开心" },
    { k: "trigger", label: "起因", type: "text", ph: "不让看电视、玩具被抢…" },
    { k: "how", label: "怎么处理的", type: "text", ph: "抱着安抚、冷静角、转移注意…" },
    { k: "minutes", label: "持续（分钟）", type: "num" },
    { k: "note", label: "备注", type: "text" } ] },
  /* ---- 学龄期起：陪伴、情绪、自律、社交 ---- */
  companion: { label: "陪伴", icon: "🤗", color: "#C2677B", fields: [
    { k: "kind", label: "做什么", type: "seg", opts: ["谈心", "游戏", "运动", "外出", "一起读书", "一起吃饭", "其他"], def: "谈心" },
    { k: "who", label: "谁陪的", type: "seg", opts: ["爸爸", "妈妈", "爸爸妈妈", "其他家人"] },
    { k: "minutes", label: "时长（分钟）", type: "num", half: 1 },
    { k: "what", label: "内容", type: "text", half: 1, ph: "聊了什么、玩了什么…" },
    { k: "note", label: "备注", type: "area", ph: "孩子的反应、想记住的话…" } ] },
  mood: { label: "情绪", icon: "🌤", color: "#4F8FA8", vis: "private", fields: [
    { k: "level", label: "心情（1 很低落 – 5 很好）", type: "range", min: 1, max: 5 },
    { k: "kind", label: "状态", type: "seg", opts: ["平静", "开心", "低落", "烦躁生气", "焦虑压力", "委屈难过"], def: "平静" },
    { k: "trigger", label: "起因", type: "text", ph: "考试、和朋友闹矛盾、被批评…" },
    { k: "how", label: "怎么调整的", type: "text", ph: "聊聊、运动、听音乐、独处…" },
    { k: "note", label: "心里话 / 备注", type: "area", ph: "孩子说的、你观察到的…" } ] },
  habit: { label: "自律", icon: "🎯", color: "#5F7F9B", vis: "private", fields: [
    { k: "kind", label: "哪方面", type: "seg", opts: ["作息", "学习作业", "运动", "屏幕", "家务", "节制"], def: "作息" },
    { k: "what", label: "内容", type: "text", ph: "11 点前睡、作业先做完、少喝饮料…" },
    { k: "minutes", label: "时长（分钟，选填）", type: "num", half: 1 },
    { k: "self", label: "不用提醒，自己做到的", type: "check" },
    { k: "note", label: "备注", type: "text" } ] },
  social: { label: "社交", icon: "👫", color: "#5B8E5A", vis: "private", fields: [
    { k: "kind", label: "情况", type: "seg", opts: ["和朋友相处", "发生矛盾", "帮助别人", "认识新朋友", "团体活动", "网络社交"], def: "和朋友相处" },
    { k: "who", label: "和谁", type: "text", half: 1, ph: "同学、队友、邻居…" },
    { k: "how", label: "怎么处理的", type: "text", half: 1, ph: "道歉、聊开了、找老师…" },
    { k: "note", label: "备注", type: "area", ph: "发生了什么、孩子的感受…" } ] },
  /* ---- 信仰（可选模块，设置里打开才出现；只记录一起做了什么，不给孩子打分） ---- */
  faith: { label: "信仰", icon: "🕊", color: "#8A6FB0", vis: () => stageOf().key === "teen" ? "private" : "family", fields: [
    { k: "kind", label: "做了什么", type: "seg", opts: ["家庭敬拜", "祷告", "读经", "背经", "服事", "主日聚会", "感恩", "个人灵修"], def: "家庭敬拜" },
    { k: "minutes", label: "时长（分钟）", type: "num", half: 1 },
    { k: "who", label: "和谁一起", type: "text", half: 1, ph: "全家、爸爸和老二…" },
    { k: "what", label: "内容", type: "text", ph: "诗篇 23 篇、为外婆祷告、帮邻居浇花…" },
    { k: "answered", label: "祷告已蒙应允", type: "check", show: m => m.kind === "祷告" },
    { k: "note", label: "备注", type: "area", ph: "孩子说的话、学到的…" } ] },
  /* ---- 妈妈（家庭级，不随孩子切换） ---- */
  mmed:  { label: "妈妈用药", icon: "💊", color: "var(--rose)", fields: [
    { k: "cat", label: "类别", type: "seg", opts: ["止疼药", "维生素", "铁剂", "其他"], def: "止疼药" },
    { k: "name", label: "药名", type: "text", list: "medlist", ph: "布洛芬 / 泰诺…" },
    { k: "dose", label: "剂量", type: "text", ph: "如 1片" },
    { k: "timing", label: "服药时机（按医嘱 / 说明书）", type: "seg", opts: ["不限", "空腹", "饭前", "饭后", "随餐", "睡前"], def: "不限" },
    { k: "mins", label: "饭前 / 饭后多少分钟", type: "num", show: m => m.timing === "饭前" || m.timing === "饭后" },
    { k: "note", label: "备注", type: "text" } ] },
  mbody: { label: "妈妈身体", icon: "♡", color: "#9B7BB8", fields: [
    { k: "weight", label: "体重", type: "num", dim: "wmom", step: .1, half: 1 },
    { k: "sleepHrs", label: "昨晚睡了（小时）", type: "num", step: .5, half: 1 },
    { k: "lochia", label: "恶露量", type: "seg", opts: ["无", "少", "中", "多", "1小时浸透1片"] },
    { k: "lcolor", label: "恶露颜色", type: "seg", opts: ["鲜红", "粉/褐", "黄白"] },
    { k: "pain", label: "疼痛（0 无痛 – 10 最痛）", type: "range", min: 0, max: 10 },
    { k: "mood", label: "心情（1 很低落 – 5 很好）", type: "range", min: 1, max: 5 },
    { k: "exercise", label: "恢复运动（分钟）", type: "num", half: 1, ph: "凯格尔、散步…" },
    { k: "bp", label: "血压（选填）", type: "text", half: 1, ph: "120/80" },
    { k: "note", label: "备注", type: "area", ph: "伤口、乳房胀痛、情绪…" } ] }
};
const typeLabel = type => t((TYPES[type] || {}).label || type);
// icon for one record: same choices as the quick-add buttons (stages.js), so nursing shows 🤱 and not the bottle
const SUB_ICONS = {
  feed: { method: { "亲喂": "🤱", "混合": "🤱", "配方奶": "🥛", "配方奶/幼儿奶": "🥛", "全脂牛奶": "🥛", "2% 低脂": "🥛", "1% 低脂": "🥛", "脱脂": "🥛", "豆奶/植物奶": "🥛" } },
  food: { meal: { "辅食": "🥣", "早餐": "🍚", "午餐": "🍚", "晚餐": "🍚", "加餐": "🍚", "奶": "🥛" } },
  activity: { kind: { "阅读": "📚", "户外": "🌳", "幼儿园": "🏫", "屏幕": "📱" } },
  faith: { kind: { "祷告": "🙏", "家庭敬拜": "🎶", "读经": "📖", "服事": "🤲" } }
};
function iconOf(e){
  const T = TYPES[e.type]; if (!T) return "•";
  const sub = SUB_ICONS[e.type]; if (!sub) return T.icon;
  const [k, map] = Object.entries(sub)[0];
  return map[e[k]] || T.icon;
}
// a baby-health record taken at a clinic (well-child checkup or sick visit) rather than at home
const isVisit = e => e.type === "baby" && !!e.src && e.src !== "自己记录";

// one line per record for lists, tables and CSV; stored option values are translated, free text is not
function summary(e){
  const p = [];
  const v = x => x ? t(x) : "";
  switch (e.type) {
    case "feed":
      p.push(v(e.method) || t("喂奶"));
      if (e.left) p.push(t("左{n}分", { n: e.left })); if (e.right) p.push(t("右{n}分", { n: e.right })); if (e.ml) p.push(fmtU("vol", e.ml)); break;
    case "diaper": if (e.pee) p.push(t("尿")); if (e.poop) p.push(e.color ? t("{label}（{u}）", { label: t("便"), u: t(e.color) }) : t("便")); if (e.rash && e.rash !== "无") p.push(t("尿布疹：{r}", { r: t(e.rash) }) + (e.cream ? t("（已涂药膏）") : "")); break;
    case "sleep": p.push(e.end ? t("睡到 {t} · {d}", { t: hm(e.end), d: dur(e.end - e.ts) }) : t("正在睡")); if (e.where) p.push(t(e.where)); if (e.how) p.push(t(e.how)); break;
    case "baby": if (isVisit(e)) { p.push(t(e.src)); const w = placeText(e); if (w) p.push(w); } if (e.temp) p.push(`${t("体温")} ${fmtU("temp", e.temp)}`); if (e.weight) p.push(`${t("体重")} ${fmtU("wbaby", e.weight)}`); if (e.length) p.push(`${t("身长")} ${fmtU("len", e.length)}`); if (e.head) p.push(`${t("头围")} ${fmtU("len", e.head)}`); for (const [l, v] of extraParts(e)) p.push(`${t(l)} ${v}`); if (!p.length) p.push(t("健康记录")); break;
    case "bmed": p.push(v(e.cat), e.name || "", e.dose || ""); break;
    case "mmed": p.push(v(e.cat), e.name || "", e.dose || "", timingText(timingOf(e, null), t)); break;
    case "vax": p.push(e.name || t("疫苗"), v(e.dose), v(e.site), e.reaction && e.reaction !== "无" ? t("反应：{r}", { r: t(e.reaction) }) : ""); break;
    case "mbody": if (e.weight) p.push(`${t("体重")} ${fmtU("wmom", e.weight)}`); if (e.lochia) p.push(`${t("恶露")} ${t(e.lochia)}`); if (e.pain != null) p.push(`${t("疼痛")} ${e.pain}`); if (e.mood != null) p.push(`${t("心情")} ${e.mood}/5`); if (e.sleepHrs) p.push(t("睡 {h}h", { h: e.sleepHrs })); break;
    case "food": p.push(v(e.meal), e.foods || "", v(e.amount), v(e.called), e.washed ? t("饭前洗手") : "", e.minutes ? t("{n}分钟", { n: e.minutes }) : "", v(e.focus), e.newFood ? t("新食物") : "", e.reaction && e.reaction !== "无" ? t("反应：{r}", { r: t(e.reaction) }) : ""); break;
    case "milestone": p.push(v(e.cat), e.name || t("里程碑")); break;
    case "potty": p.push(v(e.what), v(e.where), e.self ? t("自己说要去") : ""); break;
    case "night": p.push(v(e.result), v(e.wear), e.woke ? t("夜里自己醒来去尿") : "", e.drink ? t("睡前喝水：{s}", { s: t(e.drink) }) : ""); break;
    case "speech": p.push(v(e.kind), e.words ? `「${e.words}」` : "", e.lang && e.lang !== "中文" ? t(e.lang) : ""); break;
    case "activity": p.push(v(e.kind) || t("活动"), e.what || "", e.minutes ? t("{n}分钟", { n: e.minutes }) : ""); break;
    case "behavior": p.push(v(e.kind), e.trigger ? t("起因：{s}", { s: e.trigger }) : "", e.minutes ? t("{n}分钟", { n: e.minutes }) : "", e.how ? t("处理：{s}", { s: e.how }) : ""); break;
    case "companion": p.push(v(e.kind) || t("陪伴"), v(e.who), e.what || "", e.minutes ? t("{n}分钟", { n: e.minutes }) : ""); break;
    case "mood": if (e.level != null) p.push(`${t("心情")} ${e.level}/5`); p.push(v(e.kind), e.trigger ? t("起因：{s}", { s: e.trigger }) : "", e.how ? t("调整：{s}", { s: e.how }) : ""); break;
    case "routine": p.push(v(e.step) || t("习惯"), e.self ? t("自己做到") : t("提醒后做到"), e.note || ""); break;
    case "habit": p.push(v(e.kind) || t("自律"), e.what || "", e.minutes ? t("{n}分钟", { n: e.minutes }) : "", e.self ? t("自己做到") : ""); break;
    case "faith": p.push(v(e.kind) || t("信仰"), e.what || "", e.minutes ? t("{n}分钟", { n: e.minutes }) : "", e.answered ? t("已蒙应允") : ""); break;
    case "social": p.push(v(e.kind), e.who || "", e.how ? t("处理：{s}", { s: e.how }) : ""); break;
  }
  return p.filter(Boolean).join(" · ");
}
function flags(e){
  const f = [];
  const ageDays = babyAgeDays(e.ts, childOf(e));
  if (e.type === "baby" && e.temp >= 38) f.push(ageDays != null && ageDays < 90 ? t("3个月内宝宝体温≥38℃：请立即联系儿科医生或急诊") : t("发热：留意精神状态，按医生建议处理"));
  if (e.type === "diaper" && e.poop && e.color === "白/灰白") f.push(t("灰白色大便可能提示肝胆问题，请尽快就医"));
  if (e.type === "diaper" && e.poop && e.color === "带血") f.push(t("大便带血：请联系儿科医生"));
  if (e.type === "diaper" && e.poop && e.color === "黑（胎便）" && ageDays != null && ageDays > 5) f.push(t("出生5天后仍为黑色大便：请咨询医生"));
  if (e.type === "diaper" && e.rash === "严重") f.push(t("严重尿布疹：涂药膏；如果破皮、起水泡或 3 天没好转，请联系儿科医生"));
  if (e.type === "food" && ["皮疹", "呕吐", "腹泻"].includes(e.reaction)) f.push(t("进食后{r}可能是食物过敏：记下吃了什么并咨询医生；如出现嘴唇或面部肿胀、呼吸困难、全身荨麻疹，请立即就医", { r: t(e.reaction) }));
  if (e.type === "vax" && ["发热", "其他"].includes(e.reaction)) f.push(t("接种后若出现高热、持续哭闹超过3小时、呼吸困难、面部肿胀或全身荨麻疹，请及时就医"));
  if (e.type === "mbody" && e.lochia === "1小时浸透1片") f.push(t("出血量大（约1小时浸透1片卫生巾）：属于紧急警示信号，请立即就医"));
  if (e.type === "mood" && e.level != null && e.level <= 1) f.push(t("如果持续低落，或有伤害自己的想法，请尽快联系医生、学校辅导员或可信任的人（美国可拨打或发短信 988）"));
  if (e.type === "mbody" && e.mood != null && e.mood <= 1) f.push(t("如果持续低落或有伤害自己/宝宝的念头，请马上联系医生或身边可信任的人"));
  return f;
}

export { TYPES, DIAPER_ICON, iconOf, typeLabel, isVisit, summary, flags };
