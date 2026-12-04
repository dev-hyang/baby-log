import { t } from "./i18n.js";
import { LS_KEY, S, activeKids, childName, childOf, isKidType } from "./state.js";
import { faithOn, milestoneNames, stageTypes } from "./stages.js";
import { SB, canEdit, memberName, otherMembers, visSupported } from "./sync.js";
import { TYPES, flags, iconOf, summary, typeLabel } from "./types.js";
import { DISP_DEC, KG_LB, fromDisp, isUS, toDisp, trim, unitOf } from "./units.js";
import { $, dayKey, esc, fromInput, hm, newId, num, toInput } from "./util.js";
import { formBar, formMenu } from "./shared/ui-form.js";

/* ============ sheet as a page ============
   The record form replaces the page content instead of floating over it, so nothing depends on how a given
   iOS version sizes the viewport around its toolbars. Back gesture / back button closes it. */
let sheetScrollY = 0, sheetKind = null; // "form" | "pick"
// the page manages its own scroll position when the sheet's history entry is popped
try { history.scrollRestoration = "manual"; } catch (e) {}
function showSheet(kind){
  const d = $("#sheet");
  sheetKind = kind;
  if (!d.open) {
    sheetScrollY = window.scrollY;
    d.show(); // non-modal: rendered in page flow
    document.body.classList.add("sheet-open");
    try { history.pushState({ sheet: 1 }, ""); } catch (e) {}
  }
  window.scrollTo(0, 0);
  const first = d.querySelector(".sheet-head h3"); if (first) { first.tabIndex = -1; first.focus({ preventScroll: true }); }
}
// Runs once per close, whether we closed the sheet ourselves or the browser did (back gesture); returns to
// where the form was opened.
function onSheetClosed(){
  if (sheetKind == null) return;
  sheetKind = null;
  document.body.classList.remove("sheet-open");
  window.scrollTo(0, sheetScrollY); requestAnimationFrame(() => window.scrollTo(0, sheetScrollY));
  if (history.state && history.state.sheet) { try { history.back(); } catch (e) {} }
}
function closeSheet(){ const d = $("#sheet"); if (d.open) d.close(); onSheetClosed(); }
$("#sheet").addEventListener("close", onSheetClosed);
window.addEventListener("popstate", () => { if ($("#sheet").open) closeSheet(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && $("#sheet").open) closeSheet(); });

// 页头只有标题和（可选的）右上角 ⋯ 菜单；关闭靠底部的「取消」/「关闭」按钮（closeBar）或返回手势，不再有顶部关闭按钮
const head = (title, menu = "") => `<div class="sheet-head"><h3 id="sheetTitle">${title}</h3>${menu}</div>`;
const closeBar = (label = "取消") => formBar("edit", [{ role: "cancel", label: t(label), attrs: 'data-act="close"' }]);
// suggestion lists for free-text fields, shown in the interface language
const VAX_LIST = ["乙肝疫苗 HepB", "卡介苗 BCG", "脊灰疫苗 IPV/OPV", "百白破 DTaP", "Hib 疫苗", "肺炎球菌疫苗 PCV", "轮状病毒疫苗 RV", "麻腮风 MMR", "水痘疫苗 VAR", "甲肝疫苗 HepA", "乙脑疫苗 JE", "流脑疫苗 MenA/MenAC", "流感疫苗 Flu", "新冠疫苗 COVID-19", "RSV 单抗 nirsevimab"];
const MED_LIST = ["布洛芬", "泰诺（对乙酰氨基酚）", "复合维生素", "铁剂", "钙片"];
const FOOD_LIST = ["高铁米粉", "南瓜泥", "红薯泥", "胡萝卜泥", "土豆泥", "苹果泥", "香蕉", "牛油果", "蛋黄", "鸡蛋", "豆腐", "鱼肉", "鸡肉", "牛肉", "猪肝", "酸奶", "粥", "面条", "花生酱（稀）", "西兰花", "菠菜", "草莓", "橙子"];
const selHTML = (id, label, k, opts, v, { blank = true } = {}) => `<label for="${id}">${label}</label><select id="${id}" data-segsel="${k}"${blank ? "" : " data-req"}>${blank ? `<option value="">—</option>` : ""}${opts.map(([o, l]) => `<option value="${esc(o)}"${v === o ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
const datalist = (id, items) => `<datalist id="${id}">${items.map(v => `<option value="${esc(v)}">`).join("")}</datalist>`;

/* ============ form sheet ============ */
let draft = null;
function openForm(type, existing, preset){
  const T = TYPES[type];
  if (existing && !canEdit(existing)) { drawReadOnly(existing); showSheet("form"); return; }
  draft = existing ? { ...existing } : { id: newId(), type, ts: Date.now(), ...(isKidType(type) ? { child: S.childId } : {}), ...preset };
  if (!existing && visSupported()) { const v = visDefault(type); if (v !== "family") draft.vis = v; }
  if (!existing) for (const f of T.fields) { const d = typeof f.def === "function" ? f.def(draft) : f.def; if (d !== undefined && draft[f.k] === undefined) draft[f.k] = d; }
  drawForm(); showSheet("form");
}
function drawForm(focusKey){
  const T = TYPES[draft.type], isNew = !S.entries.some(e => e.id === draft.id);
  const nowMax = toInput(Date.now()); // records are things that already happened: the pickers grey out anything later than now
  if (draft.type === "diaper" && draft.poop && !draft.color) draft.color = "黄"; // ticking 便 defaults the color to yellow
  const fieldsHTML = T.fields.filter(f => !f.show || f.show(draft)).map(f => {
    const v = draft[f.k], id = "f_" + f.k, label = t(f.label), ph = esc(f.ph ? t(f.ph) : "");
    let inner = "";
    if (f.type === "seg") {
      let opts = typeof f.opts === "function" ? f.opts(draft) : f.opts;
      if (v && !opts.includes(v)) opts = [...opts, v]; // an older record whose option no longer fits the age list stays visible
      inner = selHTML(id, label, f.k, opts.map(o => [o, t(o)]), v, { blank: !f.req });
    }
    else if (f.type === "check") inner = `<label class="check"><input type="checkbox" data-f="${f.k}" ${v ? "checked" : ""}>${label}</label>`;
    else if (f.type === "num" && f.dim === "wbaby" && isUS()) {
      const tot = v == null || v === "" ? null : +v * KG_LB * 16;
      let lb = tot == null ? "" : Math.floor(tot / 16), oz = tot == null ? "" : trim(tot - lb * 16, 1);
      if (oz === "16") { lb++; oz = "0"; }
      inner = `<div class="lab">${t("{label}（{u}）", { label, u: "lb + oz" })}</div><div class="row2">
        <input id="${id}" aria-label="${label} ${t("磅 lb")}" type="number" inputmode="decimal" step="1" min="0" data-wpart="lb" data-orig="${lb}" value="${lb}" placeholder="lb">
        <input aria-label="${label} ${t("盎司 oz")}" type="number" inputmode="decimal" step="0.1" min="0" max="15.9" data-wpart="oz" data-orig="${oz}" value="${oz}" placeholder="oz"></div>`;
    }
    else if (f.type === "num") {
      const dv = f.dim ? (v == null || v === "" ? "" : trim(toDisp(f.dim, v), DISP_DEC[f.dim])) : (v ?? "");
      inner = `<label for="${id}">${f.dim ? t("{label}（{u}）", { label, u: unitOf(f.dim) }) : label}</label><input id="${id}" type="number" inputmode="decimal" step="${f.dim && isUS() ? "any" : (f.step || 1)}" min="0" data-f="${f.k}" ${f.dim ? `data-dim="${f.dim}" data-orig="${dv}"` : ""} value="${dv}" placeholder="${ph}">`;
    }
    else if (f.type === "datetime") inner = `<label for="${id}">${label}</label><input id="${id}" type="datetime-local" data-f="${f.k}" data-kind="dt" max="${nowMax}" value="${v ? toInput(v) : ""}">`;
    else if (f.type === "range") inner = `<label for="${id}">${label}</label><div class="range"><input id="${id}" type="range" min="${f.min}" max="${f.max}" data-f="${f.k}" value="${v ?? Math.round((f.min + f.max) / 2)}"><output class="num" style="min-width:24px">${v ?? "–"}</output></div>`;
    else if (f.type === "area") inner = `<label for="${id}">${label}</label><textarea id="${id}" data-f="${f.k}" placeholder="${ph}">${esc(v || "")}</textarea>`;
    else inner = `<label for="${id}">${label}</label><input id="${id}" type="text" data-f="${f.k}" value="${esc(v || "")}" ${f.list ? `list="${f.list}"` : ""} placeholder="${ph}">`;
    const hint = typeof f.hint === "function" ? f.hint(draft) : f.hint;
    return `<div class="field" ${f.half ? 'data-half="1"' : ""}>${inner}${hint ? `<p class="small muted" style="margin:6px 0 0">${esc(hint)}</p>` : ""}</div>`;
  });
  // pair half-width fields
  const out = []; for (let i = 0; i < fieldsHTML.length; i++) {
    if (fieldsHTML[i].includes('data-half="1"') && fieldsHTML[i + 1]?.includes('data-half="1"')) { out.push(`<div class="row2">${fieldsHTML[i]}${fieldsHTML[i + 1]}</div>`); i++; } else out.push(fieldsHTML[i]);
  }
  const fl = flags(draft);
  const menu = isNew ? "" : formMenu([{ label: t("删除"), attrs: 'data-act="del"', tone: "danger" }], { label: t("更多操作") });   // 删除不常用：放页头右上角 ⋯
  $("#sheetIn").innerHTML = `${head(`${iconOf(draft)} ${t(isNew ? "记录{type}" : "修改{type}", { type: typeLabel(draft.type) })}`, menu)}
    ${draft.type === "faith" && S.settings.faith.statement ? `<p class="small muted" style="margin:0 0 10px">${esc(S.settings.faith.statement)}</p>` : ""}
    ${whoHTML(isNew)}
    <div class="field"><label for="f_ts">${draft.type === "sleep" ? t("入睡时间") : t("时间")}</label><input id="f_ts" type="datetime-local" data-f="ts" data-kind="dt" max="${nowMax}" value="${toInput(draft.ts)}"></div>
    ${out.join("")}
    ${fl.map(f => `<div class="warnline" role="alert">${esc(f)}</div>`).join("")}
    ${datalist("vaxlist", VAX_LIST.map(v => t(v)))}${datalist("medlist", MED_LIST.map(v => t(v)))}${datalist("foodlist", FOOD_LIST.map(v => t(v)))}${datalist("milestonelist", milestoneNames())}
    ${visHTML()}
    ${formBar("edit", [{ role: "cancel", label: t("取消"), attrs: 'data-act="close"' }, { role: "save", label: t("保存"), attrs: 'data-act="save"' }])}`;
  if (focusKey) { const el = $("#sheetIn").querySelector(`[data-segsel="${focusKey}"]`); el && el.focus(); }
}
/* Who can see the record (family mode with migration 012 only). New records start from the type's default
   (the private-by-default types, see types.js) or the last choice made for that type on this device; only the
   author can change it, so someone else's family-wide record shows no control. */
const VIS_KEY = LS_KEY + ".vis.";
function visDefault(type){
  let last = null; try { last = localStorage.getItem(VIS_KEY + type); } catch (e) {}
  const dflt = (TYPES[type] || {}).vis; // a fixed value, or a function of the child's stage
  return last === "private" || last === "family" ? last : (typeof dflt === "function" ? dflt() : dflt) || "family";
}
function rememberVis(e){ try { localStorage.setItem(VIS_KEY + e.type, e.vis === "private" ? "private" : "family"); } catch (err) {} }
const VIS_OPTS = [["private", "仅我"], ["shared", "指定家人"], ["family", "全家"]];
const VIS_HINT = { private: "只有你能看到，家主也看不到。", shared: "你选的家人能看到，但不能修改。", family: "家里所有加入的人都能看到。" };
function visHTML(){
  if (!visSupported() || (draft.cby && SB.user && draft.cby !== SB.user.id)) return "";
  const cur = draft.vis || "family", others = otherMembers();
  return `<div class="field">${selHTML("f_vis", t("谁能看到"), "vis", VIS_OPTS.map(([v, l]) => [v, t(l)]), cur, { blank: false })}
    ${cur === "shared" ? (others.length
      ? `<div class="seg" role="group" aria-label="${t("选择家人")}" style="margin-top:8px">${others.map(m => `<button type="button" data-with="${esc(m.id)}" aria-pressed="${(draft.with || []).includes(m.id)}">${esc(m.name)}</button>`).join("")}</div>`
      : `<p class="small muted" style="margin:8px 0 0">${t("家里还没有其他成员。")}</p>`) : ""}
    <p class="small muted" style="margin:6px 0 0">${t(VIS_HINT[cur])}</p></div>`;
}
// a record shared with this member by someone else: readable, not editable (the server refuses the write)
function drawReadOnly(e){
  draft = null;
  const T = TYPES[e.type], name = memberName(e.cby) || t("家人");
  $("#sheetIn").innerHTML = `${head(`${iconOf(e)} ${typeLabel(e.type)}`)}
    <div class="panel"><p><b>${esc(summary(e) || typeLabel(e.type))}</b></p>
      <p class="small muted">${esc(dayKey(e.ts))} ${esc(hm(e.ts))}</p>
      ${e.note ? `<p>${esc(e.note)}</p>` : ""}
      <p class="small muted">${t("{name} 分享给你的记录，只有对方可以修改。", { name: esc(name) })}</p></div>
    ${closeBar("关闭")}`;
}
/* Which child the record belongs to. The form opens for the child shown on the page, so by default this is
   one quiet line; "换一个孩子" expands the choice. A new activity can be shared by several children (reading
   to both), so it offers multi-select and saves one entry per child. */
function whoHTML(isNew){
  const kids = activeKids();
  if (!isKidType(draft.type) || kids.length < 2) return "";
  const cur = childOf(draft);
  if (["activity", "companion", "faith"].includes(draft.type) && isNew) {
    const sel = new Set([cur, ...(draft.also || [])]);
    return `<div class="field"><div class="lab" id="f_child">${t("哪个孩子（可多选，一起做的活动会各记一条）")}</div><div class="seg" role="group" aria-labelledby="f_child">${kids.map(c => `<button type="button" data-who="${esc(c.id)}" aria-pressed="${sel.has(c.id)}">${esc(c.name || t("宝宝"))}</button>`).join("")}</div></div>`;
  }
  if (draft._pick) return `<div class="field">${selHTML("f_child", t("记录给哪个孩子"), "child", kids.map(c => [c.id, c.name || t("宝宝")]), cur, { blank: false })}</div>`;
  return `<div class="field who"><span class="small muted">${t("记录给")}</span><b>${esc(childName(cur))}</b><button type="button" class="chip" data-act="who-change">${t("换一个孩子")}</button></div>`;
}
function readDraftInputs(){
  $("#sheetIn").querySelectorAll("[data-f]").forEach(el => {
    const k = el.dataset.f;
    if (el.type === "checkbox") draft[k] = el.checked;
    else if (el.dataset.kind === "dt") draft[k] = fromInput(el.value);
    else if (el.dataset.dim) { if (el.value !== el.dataset.orig) draft[k] = fromDisp(el.dataset.dim, el.value); } // untouched → keep exact stored value
    else if (el.type === "number" || el.type === "range") draft[k] = num(el.value);
    else draft[k] = el.value.trim();
  });
  const lbEl = $("#sheetIn [data-wpart=lb]"), ozEl = $("#sheetIn [data-wpart=oz]");
  if (lbEl && (lbEl.value !== lbEl.dataset.orig || ozEl.value !== ozEl.dataset.orig)) {
    const lb = num(lbEl.value) || 0, oz = num(ozEl.value) || 0;
    draft.weight = (lbEl.value === "" && ozEl.value === "") ? null : +((lb + oz / 16) / KG_LB).toFixed(4);
  }
  if (!draft.ts) draft.ts = Date.now();
}
function pickType(){
  draft = null;
  const first = stageTypes(), rest = Object.keys(TYPES).filter(k => !first.includes(k) && (k !== "faith" || faithOn()));
  const grid = keys => `<div class="quick">${keys.map(k => `<button data-add="${k}"><i>${TYPES[k].icon}</i>${typeLabel(k)}</button>`).join("")}</div>`;
  $("#sheetIn").innerHTML = `${head(t("补记哪一类？"))}
  ${grid(first)}
  ${rest.length ? `<h2>${t("其他")}</h2>${grid(rest)}` : ""}${closeBar()}`;
  showSheet("pick");
}

export { sheetScrollY, showSheet, closeSheet, head, closeBar, draft, openForm, drawForm, readDraftInputs, pickType, rememberVis };
