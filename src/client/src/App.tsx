import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Trip = State["trips"][number];
type Walk = State["walks"][number];
type Fish = State["fish"][number];

const THEMES = ["河边微风", "公园绿荫", "老街小巷", "夜景灯光", "咖啡面包", "随机漫游"];
const FISH_COLORS = ["#f97316", "#22c55e", "#38bdf8", "#eab308", "#ec4899", "#a78bfa", "#94a3b8", "#ef4444"];

const inputCls = "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base text-[var(--text)] outline-none focus:border-[var(--accent)]";
const labelCls = "block text-sm font-medium text-[var(--dim)] mb-1";
const btnPrimary = "rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50 min-h-11";
const btnGhost = "rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--text)] disabled:opacity-50 min-h-10";

function fmt(n: number, d = 0) { return n.toFixed(d); }
function hoursText(h: number) {
  const hh = Math.floor(h); const mm = Math.round((h - hh) * 60);
  return hh > 0 ? `${hh} 小时 ${mm} 分` : `${mm} 分钟`;
}

/* ---------- 摩托计算 ---------- */
type Stop = { km: number; kind: "start" | "fuel" | "rest" | "both" | "end"; label: string; detail: string };
function calcTrip(t: Trip) {
  const safeFull = Math.max(0, ((t.tankL - t.reserveL) / t.consumption) * 100);
  const firstRange = Math.max(0, ((t.tankL * t.startFuelPct) / 100 - t.reserveL) / t.consumption * 100);
  const fuelKms: number[] = [];
  if (safeFull > 10) {
    let km = firstRange;
    while (km < t.distanceKm - 5 && fuelKms.length < 30) { fuelKms.push(Math.round(km)); km += safeFull; }
  }
  const restKms: number[] = [];
  for (let km = t.restEveryKm; km < t.distanceKm - 10; km += t.restEveryKm) restKms.push(Math.round(km));

  const stops: Stop[] = [{ km: 0, kind: "start", label: t.startPlace || "出发", detail: `油量 ${fmt(t.startFuelPct)}% · 约 ${fmt((t.tankL * t.startFuelPct) / 100, 1)} L` }];
  const usedRest = new Set<number>();
  for (const fk of fuelKms) {
    const near = restKms.find((rk) => Math.abs(rk - fk) <= 12 && !usedRest.has(rk));
    if (near !== undefined) usedRest.add(near);
    stops.push({
      km: fk, kind: near !== undefined ? "both" : "fuel",
      label: near !== undefined ? "加油 + 休息" : "加油点",
      detail: `到此剩约 ${fmt(t.reserveL, 1)} L 保留油 · 加满约需 ${fmt(t.tankL - t.reserveL, 1)} L`,
    });
  }
  for (const rk of restKms) {
    if (usedRest.has(rk)) continue;
    stops.push({ km: rk, kind: "rest", label: "休息点", detail: `已骑约 ${hoursText(rk / t.avgSpeed)}，下车活动 10 分钟` });
  }
  stops.sort((a, b) => a.km - b.km);
  // 模拟到达油量
  let fuel = (t.tankL * t.startFuelPct) / 100; let prev = 0;
  for (const fk of fuelKms) { fuel -= ((fk - prev) * t.consumption) / 100; fuel = t.tankL; prev = fk; }
  fuel -= ((t.distanceKm - prev) * t.consumption) / 100;
  stops.push({ km: t.distanceKm, kind: "end", label: t.endPlace || "到达", detail: `预计剩油约 ${fmt(Math.max(0, fuel), 1)} L` });

  const totalFuel = (t.distanceKm * t.consumption) / 100;
  const driveH = t.distanceKm / t.avgSpeed;
  const stopMin = fuelKms.length * 15 + restKms.filter((rk) => !usedRest.has(rk)).length * 10 + usedRest.size * 5;
  return { safeFull, firstRange, fuelKms, restCount: restKms.length, stops, totalFuel, driveH, totalH: driveH + stopMin / 60, endFuel: fuel };
}

/* ---------- 小组件 ---------- */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><span className={labelCls}>{label}</span>{children}</div>;
}
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-[var(--surface2)] px-3 py-2.5">
      <div className="text-xs text-[var(--dim)]">{label}</div>
      <div className="num text-lg font-bold leading-tight">{value}</div>
      {sub && <div className="text-xs text-[var(--dim)]">{sub}</div>}
    </div>
  );
}

export function App() {
  const qc = useQueryClient();
  const state = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const [tab, setTab] = useState<"moto" | "walk" | "fish">("moto");
  const [notice, setNotice] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const invalidate = () => qc.invalidateQueries({ queryKey: ["state"] });
  const onErr = (e: unknown) => setNotice(e instanceof Error ? e.message : "操作失败，请重试");

  const loadExample = useMutation({ mutationFn: () => api.loadExample({}), onSuccess: () => { setNotice("示例已载入，可随时清空。"); invalidate(); }, onError: onErr });
  const clearExamples = useMutation({ mutationFn: () => api.clearExamples({}), onSuccess: () => { setNotice("示例已清空。"); invalidate(); }, onError: onErr });
  const clearAll = useMutation({ mutationFn: () => api.clearAll({}), onSuccess: () => { setNotice("全部记录已清空。"); setConfirmClear(false); invalidate(); }, onError: onErr });

  const data = state.data;
  const hasExample = !!data && (data.trips.some((t) => t.isExample) || data.walks.some((w) => w.isExample) || data.fish.some((f) => f.isExample));

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-3xl px-4 pb-16">
        <header className="pt-5 pb-3">
          <h1 className="text-2xl font-extrabold tracking-tight">出行路线合集</h1>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {data?.profile?.nickname ? `${data.profile.nickname}，` : ""}摩托算加油、散步摇路线、钓鱼进水槽。
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {!hasExample && <button type="button" className={btnGhost} disabled={loadExample.isPending} onClick={() => loadExample.mutate()}>载入示例看看</button>}
            {hasExample && <button type="button" className={btnGhost} disabled={clearExamples.isPending} onClick={() => clearExamples.mutate()}>清空示例</button>}
            {confirmClear ? (
              <>
                <button type="button" className="rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white min-h-10" disabled={clearAll.isPending} onClick={() => clearAll.mutate()}>确认清空全部记录</button>
                <button type="button" className={btnGhost} onClick={() => setConfirmClear(false)}>取消</button>
              </>
            ) : (
              <button type="button" className={btnGhost} onClick={() => setConfirmClear(true)}>清空全部</button>
            )}
          </div>
          {notice && <p role="status" className="mt-2 text-sm text-[var(--dim)]">{notice}</p>}
        </header>

        {state.isPending && <p className="py-10 text-center text-[var(--dim)]">正在打开路书…</p>}
        {state.error && <p className="py-10 text-center text-red-600">读取失败，请下拉重试。</p>}

        {data && (
          <>
            <ProfileCard data={data} onSaved={() => { setNotice("资料已保存。"); invalidate(); }} onError={onErr} />

            <nav aria-label="出行模式" className="sticky top-0 z-10 -mx-4 bg-[var(--bg)]/95 px-4 py-2 backdrop-blur">
              <div className="grid grid-cols-3 gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] p-1">
                {([["moto", "摩托路线"], ["walk", "散步路线"], ["fish", "钓鱼水槽"]] as const).map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
                    className={`rounded-full py-2.5 text-sm font-bold min-h-11 ${tab === key ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"}`}>
                    {label}
                  </button>
                ))}
              </div>
            </nav>

            {tab === "moto" && <MotoTab data={data} invalidate={invalidate} onError={onErr} setNotice={setNotice} />}
            {tab === "walk" && <WalkTab data={data} invalidate={invalidate} onError={onErr} setNotice={setNotice} />}
            {tab === "fish" && <FishTab data={data} invalidate={invalidate} onError={onErr} setNotice={setNotice} />}
          </>
        )}
      </main>
    </div>
  );
}

/* ---------- 首次自填资料 ---------- */
function ProfileCard({ data, onSaved, onError }: { data: State; onSaved: () => void; onError: (e: unknown) => void }) {
  const p = data.profile;
  const [open, setOpen] = useState(!p);
  const [nickname, setNickname] = useState(p?.nickname ?? "");
  const [homeBase, setHomeBase] = useState(p?.homeBase ?? "");
  const [tankL, setTankL] = useState(String(p?.tankL ?? 12));
  const [consumption, setConsumption] = useState(String(p?.consumption ?? 3.5));
  const [walkPref, setWalkPref] = useState(p?.walkPref ?? "公园绿荫");
  const save = useMutation({
    mutationFn: () => api.saveProfile({ nickname, homeBase, tankL: Number(tankL) || 12, consumption: Number(consumption) || 3.5, walkPref }),
    onSuccess: () => { setOpen(false); onSaved(); }, onError,
  });

  if (!open && p) {
    return (
      <section className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <p className="text-sm">
          <span className="font-bold">{p.nickname || "我的出行资料"}</span>
          <span className="text-[var(--dim)]"> · {p.homeBase || "未填出发地"} · 油箱 {p.tankL}L · 油耗 {p.consumption}L/100km · 偏好{p.walkPref}</span>
        </p>
        <button type="button" className={btnGhost} onClick={() => setOpen(true)}>修改</button>
      </section>
    );
  }
  return (
    <section className="mb-3 rounded-3xl border-2 border-dashed border-[var(--accent)] bg-[var(--surface)] p-4">
      <h2 className="text-lg font-extrabold">{p ? "修改出行资料" : "先填你的出行资料"}</h2>
      <p className="mt-1 text-sm text-[var(--dim)]">填一次，摩托算油和散步生成会自动带上。都可以之后再改。</p>
      <form className="mt-3 grid grid-cols-2 gap-3" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
        <Field label="怎么称呼你（可不填）"><input {...FIELDS.saveProfile.nickname} aria-label="称呼" className={inputCls} value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="例如：阿哲" /></Field>
        <Field label="常用出发地"><input {...FIELDS.saveProfile.homeBase} aria-label="常用出发地" className={inputCls} value={homeBase} onChange={(e) => setHomeBase(e.target.value)} placeholder="例如：城东小区" /></Field>
        <Field label="摩托油箱（升）"><input {...FIELDS.saveProfile.tankL} aria-label="油箱升数" className={inputCls} type="number" step="0.5" value={tankL} onChange={(e) => setTankL(e.target.value)} /></Field>
        <Field label="油耗（升/100km）"><input {...FIELDS.saveProfile.consumption} aria-label="油耗" className={inputCls} type="number" step="0.1" value={consumption} onChange={(e) => setConsumption(e.target.value)} /></Field>
        <Field label="散步偏好">
          <select aria-label="散步偏好" className={inputCls} value={walkPref} onChange={(e) => setWalkPref(e.target.value)}>
            {THEMES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        <div className="flex items-end gap-2">
          <button type="submit" className={btnPrimary} disabled={save.isPending}>{save.isPending ? "保存中…" : "保存资料"}</button>
          {p && <button type="button" className={btnGhost} onClick={() => setOpen(false)}>取消</button>}
        </div>
      </form>
    </section>
  );
}

/* ---------- 摩托 ---------- */
function MotoTab({ data, invalidate, onError, setNotice }: { data: State; invalidate: () => void; onError: (e: unknown) => void; setNotice: (s: string) => void }) {
  const p = data.profile;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(data.trips.length === 0);
  const [title, setTitle] = useState("");
  const [startPlace, setStartPlace] = useState(p?.homeBase ?? "");
  const [endPlace, setEndPlace] = useState("");
  const [distanceKm, setDistanceKm] = useState("200");
  const [tankL, setTankL] = useState(String(p?.tankL ?? 12));
  const [consumption, setConsumption] = useState(String(p?.consumption ?? 3.5));
  const [startFuelPct, setStartFuelPct] = useState("100");
  const [reserveL, setReserveL] = useState("1.5");
  const [avgSpeed, setAvgSpeed] = useState("55");
  const [restEveryKm, setRestEveryKm] = useState("90");
  const [notes, setNotes] = useState("");
  const [formErr, setFormErr] = useState("");

  const add = useMutation({
    mutationFn: () => api.addTrip({
      title: title.trim() || `${startPlace || "出发地"} → ${endPlace || "目的地"}`,
      startPlace, endPlace, distanceKm: Number(distanceKm), tankL: Number(tankL),
      consumption: Number(consumption), startFuelPct: Number(startFuelPct),
      reserveL: Number(reserveL), avgSpeed: Number(avgSpeed), restEveryKm: Number(restEveryKm), notes,
    }),
    onSuccess: (r) => { setSelectedId(r.id); setShowForm(false); setNotice("路线已保存，加油点和休息点算好了。"); invalidate(); },
    onError,
  });
  const del = useMutation({ mutationFn: (id: number) => api.deleteTrip({ id }), onSuccess: invalidate, onError });

  const trip = data.trips.find((t) => t.id === selectedId) ?? data.trips[0];
  const calc = useMemo(() => (trip ? calcTrip(trip) : null), [trip]);

  // 表单实时预览
  const preview = useMemo(() => {
    const d = Number(distanceKm), tk = Number(tankL), c = Number(consumption);
    if (!(d > 0 && tk > 0 && c > 0)) return null;
    return calcTrip({
      id: 0, title: "", startPlace, endPlace, distanceKm: d, tankL: tk, consumption: c,
      startFuelPct: Number(startFuelPct) || 100, reserveL: Number(reserveL) || 0,
      avgSpeed: Number(avgSpeed) || 55, restEveryKm: Number(restEveryKm) || 90, notes: "", isExample: false,
    });
  }, [distanceKm, tankL, consumption, startFuelPct, reserveL, avgSpeed, restEveryKm, startPlace, endPlace]);

  return (
    <section className="pt-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold">摩托路线 · 算油与休息</h2>
        <button type="button" className={btnPrimary} onClick={() => setShowForm((v) => !v)}>{showForm ? "收起" : "＋ 新路线"}</button>
      </div>

      {showForm && (
        <form className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4" onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!(Number(distanceKm) > 0)) { setFormErr("请填写全程公里数。"); return; }
          if (Number(reserveL) >= Number(tankL)) { setFormErr("保留油量要小于油箱容量。"); return; }
          setFormErr(""); add.mutate();
        }}>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><Field label="路线名称"><input {...FIELDS.addTrip.title} aria-label="路线名称" className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：周末山路环线" /></Field></div>
            <Field label="出发地"><input {...FIELDS.addTrip.startPlace} aria-label="出发地" className={inputCls} value={startPlace} onChange={(e) => setStartPlace(e.target.value)} /></Field>
            <Field label="目的地"><input {...FIELDS.addTrip.endPlace} aria-label="目的地" className={inputCls} value={endPlace} onChange={(e) => setEndPlace(e.target.value)} /></Field>
            <Field label="全程公里"><input {...FIELDS.addTrip.distanceKm} aria-label="全程公里" className={inputCls} type="number" value={distanceKm} onChange={(e) => setDistanceKm(e.target.value)} /></Field>
            <Field label="出发油量 %"><input {...FIELDS.addTrip.startFuelPct} aria-label="出发油量百分比" className={inputCls} type="number" value={startFuelPct} onChange={(e) => setStartFuelPct(e.target.value)} /></Field>
            <Field label="油箱（升）"><input {...FIELDS.addTrip.tankL} aria-label="路线油箱" className={inputCls} type="number" step="0.5" value={tankL} onChange={(e) => setTankL(e.target.value)} /></Field>
            <Field label="油耗（升/100km）"><input {...FIELDS.addTrip.consumption} aria-label="路线油耗" className={inputCls} type="number" step="0.1" value={consumption} onChange={(e) => setConsumption(e.target.value)} /></Field>
            <Field label="保留油量（升）"><input {...FIELDS.addTrip.reserveL} aria-label="保留油量" className={inputCls} type="number" step="0.5" value={reserveL} onChange={(e) => setReserveL(e.target.value)} /></Field>
            <Field label="平均时速 km/h"><input {...FIELDS.addTrip.avgSpeed} aria-label="平均时速" className={inputCls} type="number" value={avgSpeed} onChange={(e) => setAvgSpeed(e.target.value)} /></Field>
            <Field label="每多少 km 休息"><input {...FIELDS.addTrip.restEveryKm} aria-label="休息间隔公里" className={inputCls} type="number" value={restEveryKm} onChange={(e) => setRestEveryKm(e.target.value)} /></Field>
            <Field label="备注"><input {...FIELDS.addTrip.notes} aria-label="路线备注" className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="路况、装备…" /></Field>
          </div>
          {preview && (
            <p className="mt-3 rounded-2xl bg-[var(--surface2)] px-3 py-2 text-sm">
              预览：满箱安全续航约 <b className="num">{fmt(preview.safeFull)} km</b>，全程耗油约 <b className="num">{fmt(preview.totalFuel, 1)} L</b>，
              需加油 <b className="num">{preview.fuelKms.length}</b> 次{preview.fuelKms.length > 0 && <>（约在 {preview.fuelKms.join("、")} km 处）</>}，
              休息 <b className="num">{preview.restCount}</b> 次，总耗时约 <b>{hoursText(preview.totalH)}</b>。
            </p>
          )}
          {formErr && <p role="alert" className="mt-2 text-sm text-red-600">{formErr}</p>}
          <button type="submit" className={`${btnPrimary} mt-3 w-full`} disabled={add.isPending}>{add.isPending ? "保存中…" : "保存路线并生成停靠点"}</button>
        </form>
      )}

      {data.trips.length > 0 && (
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="list" aria-label="已保存的摩托路线">
          {data.trips.map((t) => (
            <button key={t.id} type="button" aria-pressed={trip?.id === t.id} onClick={() => setSelectedId(t.id)}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold min-h-10 ${trip?.id === t.id ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
              {t.title} · <span className="num">{t.distanceKm}km</span>
            </button>
          ))}
        </div>
      )}

      {trip && calc ? (
        <article className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xl font-extrabold">{trip.title}</h3>
              <p className="text-sm text-[var(--dim)]">{trip.startPlace || "出发"} → {trip.endPlace || "到达"} · 油箱 {trip.tankL}L · 油耗 {trip.consumption}L/100km{trip.isExample ? " · 示例" : ""}</p>
              {trip.notes && <p className="mt-1 text-sm">{trip.notes}</p>}
            </div>
            <button type="button" aria-label={`删除路线 ${trip.title}`} className="shrink-0 rounded-full border border-[var(--border)] px-3 py-1.5 text-sm text-red-600 min-h-9" onClick={() => del.mutate(trip.id)}>删除</button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="满箱安全续航" value={`${fmt(calc.safeFull)} km`} sub={`保留 ${trip.reserveL}L 不动`} />
            <Stat label="全程耗油" value={`${fmt(calc.totalFuel, 1)} L`} sub={`加油 ${calc.fuelKms.length} 次`} />
            <Stat label="骑行 + 停靠" value={hoursText(calc.totalH)} sub={`纯骑行 ${hoursText(calc.driveH)}`} />
            <Stat label="到达剩油" value={`${fmt(Math.max(0, calc.endFuel), 1)} L`} sub={calc.endFuel < trip.reserveL ? "低于保留油，注意" : "在保留线以上"} />
          </div>
          {calc.fuelKms.length === 0 && <p className="mt-3 rounded-2xl bg-[var(--surface2)] px-3 py-2 text-sm font-semibold">一箱油足够跑完全程，出发前加满即可。</p>}
          {calc.safeFull <= 10 && <p role="alert" className="mt-3 rounded-2xl bg-red-100 px-3 py-2 text-sm font-semibold text-red-700">油箱减去保留油后续航太短，请检查油箱、油耗或保留油量。</p>}

          <ol className="mt-5 space-y-0" aria-label="停靠点时间轴">
            {calc.stops.map((s, i) => (
              <li key={`${s.km}-${i}`} className="relative flex gap-3 pb-5 last:pb-0">
                {i < calc.stops.length - 1 && <span aria-hidden className="absolute left-[17px] top-10 h-[calc(100%-2rem)] w-0.5 bg-[var(--border)]" />}
                <span aria-hidden className={`z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white ${
                  s.kind === "fuel" || s.kind === "both" ? "bg-[var(--fuel)]" : s.kind === "rest" ? "bg-[var(--water)]" : "bg-[var(--accent)]"}`}>
                  {s.kind === "fuel" ? "油" : s.kind === "both" ? "油休" : s.kind === "rest" ? "休" : s.kind === "start" ? "起" : "终"}
                </span>
                <div className="min-w-0 pt-0.5">
                  <p className="font-bold"><span className="num text-[var(--dim)]">{fmt(s.km)} km</span> · {s.label}</p>
                  <p className="text-sm text-[var(--dim)]">{s.detail} · 约 {hoursText(s.km / trip.avgSpeed)} 到达此处</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-[var(--dim)]">加油点按“油量降到保留线就加满”推算，实际请结合沿途加油站位置提前停靠。</p>
        </article>
      ) : (
        !showForm && <p className="mt-6 rounded-3xl border border-dashed border-[var(--border)] p-6 text-center text-[var(--dim)]">还没有摩托路线，点「新路线」填公里数和油耗，自动算加油点。</p>
      )}
    </section>
  );
}

/* ---------- 散步 ---------- */
function WalkTab({ data, invalidate, onError, setNotice }: { data: State; invalidate: () => void; onError: (e: unknown) => void; setNotice: (s: string) => void }) {
  const p = data.profile;
  const [startPlace, setStartPlace] = useState(p?.homeBase ?? "");
  const [theme, setTheme] = useState(p?.walkPref ?? "公园绿荫");
  const [durationMin, setDurationMin] = useState(45);
  const [pace, setPace] = useState("适中");
  const [onlyFav, setOnlyFav] = useState(false);

  const gen = useMutation({
    mutationFn: () => api.generateWalk({ startPlace, theme, durationMin, pace }),
    onSuccess: () => { setNotice("新散步路线生成好了，出发吧。"); invalidate(); }, onError,
  });
  const toggle = useMutation({
    mutationFn: (a: { id: number; field: "favorite" | "done"; value: boolean }) => api.toggleWalk(a),
    onSuccess: invalidate, onError,
  });
  const del = useMutation({ mutationFn: (id: number) => api.deleteWalk({ id }), onSuccess: invalidate, onError });

  const walks = onlyFav ? data.walks.filter((w) => w.favorite) : data.walks;
  const doneCount = data.walks.filter((w) => w.done).length;

  return (
    <section className="pt-2">
      <h2 className="text-lg font-extrabold">散步路线 · 随手摇一条</h2>
      <form className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4" onSubmit={(e: FormEvent) => { e.preventDefault(); gen.mutate(); }}>
        <Field label="从哪里出发"><input {...FIELDS.generateWalk.startPlace} aria-label="散步出发地" className={inputCls} value={startPlace} onChange={(e) => setStartPlace(e.target.value)} placeholder="例如：小区门口 / 公司楼下" /></Field>
        <div className="mt-3">
          <span className={labelCls}>主题</span>
          <div className="flex flex-wrap gap-2">
            {THEMES.map((t) => (
              <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}
                className={`rounded-full border px-4 py-2 text-sm font-semibold min-h-10 ${theme === t ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>{t}</button>
            ))}
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="时长">
            <select aria-label="散步时长" className={inputCls} value={durationMin} onChange={(e) => setDurationMin(Number(e.target.value))}>
              {[20, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} 分钟</option>)}
            </select>
          </Field>
          <Field label="步速">
            <select aria-label="散步步速" className={inputCls} value={pace} onChange={(e) => setPace(e.target.value)}>
              {["慢悠悠", "适中", "快步走"].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
        </div>
        <button type="submit" className="mt-4 w-full rounded-full bg-[var(--accent)] py-3.5 text-lg font-extrabold text-[var(--on-accent)] disabled:opacity-50 min-h-12" disabled={gen.isPending}>
          {gen.isPending ? "正在摇路线…" : "摇一条散步路线"}
        </button>
        <p className="mt-2 text-center text-xs text-[var(--dim)]">随机生成途经点和小任务，不满意再摇一条；喜欢的收藏起来。</p>
      </form>

      <div className="mt-4 flex items-center justify-between">
        <p className="text-sm text-[var(--dim)]">已生成 <b className="num">{data.walks.length}</b> 条 · 走完 <b className="num">{doneCount}</b> 条</p>
        <button type="button" aria-pressed={onlyFav} className={btnGhost} onClick={() => setOnlyFav((v) => !v)}>{onlyFav ? "看全部" : "只看收藏"}</button>
      </div>

      <div className="mt-3 space-y-3">
        {walks.map((w) => <WalkCard key={w.id} w={w} toggle={toggle.mutate} del={del.mutate} />)}
        {walks.length === 0 && <p className="rounded-3xl border border-dashed border-[var(--border)] p-6 text-center text-[var(--dim)]">{onlyFav ? "还没有收藏的路线。" : "还没有散步路线，摇一条试试。"}</p>}
      </div>
    </section>
  );
}

function WalkCard({ w, toggle, del }: { w: Walk; toggle: (a: { id: number; field: "favorite" | "done"; value: boolean }) => void; del: (id: number) => void }) {
  return (
    <article className={`rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 ${w.done ? "opacity-75" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-extrabold">{w.title}{w.done ? " · 已走完" : ""}</h3>
          <p className="text-sm text-[var(--dim)]">{w.startPlace ? `从${w.startPlace}出发 · ` : ""}{w.theme} · {w.durationMin} 分钟 · 约 <span className="num">{w.distanceKm} km</span> · {w.pace}{w.isExample ? " · 示例" : ""}</p>
        </div>
        <button type="button" aria-label={`${w.favorite ? "取消收藏" : "收藏"} ${w.title}`} aria-pressed={w.favorite}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold min-h-9 ${w.favorite ? "border-amber-400 bg-amber-100 text-amber-700" : "border-[var(--border)] text-[var(--dim)]"}`}
          onClick={() => toggle({ id: w.id, field: "favorite", value: !w.favorite })}>{w.favorite ? "★ 已收藏" : "☆ 收藏"}</button>
      </div>
      <ol className="mt-3 space-y-2.5">
        {w.stops.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-xs font-extrabold num">{i + 1}</span>
            <div>
              <p className="font-semibold leading-snug">{s.name} <span className="num text-sm font-normal text-[var(--dim)]">· {s.km} km 处</span></p>
              <p className="text-sm text-[var(--dim)]">小任务：{s.tip}</p>
            </div>
          </li>
        ))}
        <li className="flex gap-3">
          <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-extrabold text-[var(--on-accent)]">归</span>
          <p className="font-semibold leading-snug pt-0.5">原路或绕圈返回{w.startPlace ? w.startPlace : "出发点"} <span className="num text-sm font-normal text-[var(--dim)]">· 共约 {w.distanceKm} km</span></p>
        </li>
      </ol>
      <div className="mt-3 flex gap-2">
        <button type="button" className={btnGhost} onClick={() => toggle({ id: w.id, field: "done", value: !w.done })}>{w.done ? "标为未走" : "走完了"}</button>
        <button type="button" aria-label={`删除散步路线 ${w.title}`} className="rounded-full border border-[var(--border)] px-4 py-2 text-sm text-red-600 min-h-10" onClick={() => del(w.id)}>删除</button>
      </div>
    </article>
  );
}

/* ---------- 钓鱼 ---------- */
function FishSvg({ color, size }: { color: string; size: number }) {
  return (
    <svg width={size} height={size * 0.55} viewBox="0 0 100 55" aria-hidden>
      <polygon points="78,27 100,8 100,47" fill={color} opacity="0.75" />
      <ellipse cx="42" cy="27" rx="42" ry="24" fill={color} />
      <path d="M30 6 Q48 -6 62 8 Q46 14 30 6" fill={color} opacity="0.7" />
      <circle cx="20" cy="22" r="4.5" fill="#fff" />
      <circle cx="19" cy="22" r="2.4" fill="#123" />
      <path d="M38 12 Q32 27 38 43" stroke="#ffffff88" strokeWidth="3" fill="none" />
    </svg>
  );
}

function FishTab({ data, invalidate, onError, setNotice }: { data: State; invalidate: () => void; onError: (e: unknown) => void; setNotice: (s: string) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [species, setSpecies] = useState("");
  const [sizeCm, setSizeCm] = useState("");
  const [weightG, setWeightG] = useState("");
  const [caughtDate, setCaughtDate] = useState(today);
  const [place, setPlace] = useState("");
  const [bait, setBait] = useState("");
  const [color, setColor] = useState(FISH_COLORS[0] as string);
  const [note, setNote] = useState("");
  const [formErr, setFormErr] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const add = useMutation({
    mutationFn: () => api.addFish({
      species: species.trim(), sizeCm: Number(sizeCm),
      weightG: weightG ? Number(weightG) : null, caughtDate, place, bait, color, note,
    }),
    onSuccess: (r) => { setSelectedId(r.id); setSpecies(""); setSizeCm(""); setWeightG(""); setNote(""); setNotice("鱼已放进水槽。"); invalidate(); },
    onError,
  });
  const del = useMutation({ mutationFn: (id: number) => api.deleteFish({ id }), onSuccess: invalidate, onError });

  const fish = data.fish;
  const speciesCount = new Set(fish.map((f) => f.species)).size;
  const biggest = fish.reduce<Fish | null>((m, f) => (!m || f.sizeCm > m.sizeCm ? f : m), null);
  const selected = fish.find((f) => f.id === selectedId) ?? biggest;

  return (
    <section className="pt-2">
      <h2 className="text-lg font-extrabold">钓鱼记录 · 我的水槽</h2>

      {/* 水槽 */}
      <div className="relative mt-3 h-64 overflow-hidden rounded-3xl border-4 border-[var(--border)]"
        style={{ background: "linear-gradient(180deg,#7dd3fc 0%,#38bdf8 35%,#0369a1 100%)" }} role="img"
        aria-label={fish.length ? `水槽里游着 ${fish.length} 条记录的鱼` : "空水槽，记录第一条鱼后它会游进来"}>
        <div aria-hidden className="absolute inset-x-0 top-0 h-3 bg-white/40" />
        {Array.from({ length: 14 }).map((_, i) => (
          <span key={i} aria-hidden className="bubble absolute bottom-4 rounded-full border border-white/70 bg-white/20"
            style={{ left: `${6 + i * 6.8}%`, width: 5 + (i % 4) * 3, height: 5 + (i % 4) * 3, animationDuration: `${5 + (i % 5)}s`, animationDelay: `${i * 0.7}s` }} />
        ))}
        {fish.slice(0, 18).map((f, i) => {
          const px = Math.max(34, Math.min(110, 26 + f.sizeCm * 1.7));
          const top = 12 + ((i * 37) % 62);
          const leftward = i % 2 === 1;
          return (
            <button key={f.id} type="button" aria-label={`查看 ${f.species} ${f.sizeCm} 厘米`}
              onClick={() => setSelectedId(f.id)}
              className={`absolute left-0 ${leftward ? "fish-swim-l" : "fish-swim-r"}`}
              style={{ top: `${top}%`, animationDuration: `${16 + (i % 6) * 4}s`, animationDelay: `${-i * 3.2}s`, minHeight: 0 }}>
              <FishSvg color={f.color} size={px} />
            </button>
          );
        })}
        {fish.length === 0 && (
          <p className="absolute inset-0 flex items-center justify-center px-8 text-center font-bold text-white drop-shadow">水槽还空着<br />钓到第一条，记下来它就游进来</p>
        )}
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-6" style={{ background: "linear-gradient(180deg,#e7d8a8,#cbb26a)" }} />
        {[8, 22, 78, 90].map((l, i) => (
          <svg key={l} aria-hidden className="plant absolute bottom-3" style={{ left: `${l}%`, animationDelay: `${i * 0.6}s` }} width="26" height="64" viewBox="0 0 26 64">
            <path d="M13 64 Q4 40 10 16 Q14 2 8 0 Q20 12 16 34 Q22 16 24 6 Q26 30 18 64 Z" fill="#15803d" opacity="0.85" />
          </svg>
        ))}
        <span className="absolute bottom-2 right-3 rounded-full bg-black/30 px-2.5 py-0.5 text-xs font-bold text-white num">{fish.length} 条</span>
      </div>

      {selected && (
        <p className="mt-2 rounded-2xl bg-[var(--surface2)] px-3 py-2 text-sm" role="status">
          <b>{selected.species}</b> · <span className="num">{selected.sizeCm} cm</span>
          {selected.weightG ? <> · <span className="num">{selected.weightG >= 1000 ? `${fmt(selected.weightG / 1000, 2)} kg` : `${selected.weightG} g`}</span></> : null}
          {" "}· {selected.caughtDate}{selected.place ? ` · ${selected.place}` : ""}{selected.bait ? ` · 饵：${selected.bait}` : ""}{selected.note ? ` · ${selected.note}` : ""}
        </p>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="总渔获" value={`${fish.length} 条`} />
        <Stat label="鱼种" value={`${speciesCount} 种`} />
        <Stat label="最大一条" value={biggest ? `${biggest.sizeCm} cm` : "—"} sub={biggest?.species} />
      </div>

      <form className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4" onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!species.trim()) { setFormErr("请填写鱼种。"); return; }
        if (!(Number(sizeCm) > 0)) { setFormErr("请填写尺寸（厘米）。"); return; }
        setFormErr(""); add.mutate();
      }}>
        <h3 className="font-extrabold">记一条新渔获</h3>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="鱼种">
            <input {...FIELDS.addFish.species} aria-label="鱼种" className={inputCls} value={species} onChange={(e) => setSpecies(e.target.value)} placeholder="例如：鲫鱼" list="fish-species" />
            <datalist id="fish-species">{["鲫鱼", "鲤鱼", "鲈鱼", "草鱼", "白条", "黄辣丁", "黑鱼", "鳊鱼", "翘嘴", "鲶鱼"].map((s) => <option key={s} value={s} />)}</datalist>
          </Field>
          <Field label="尺寸（厘米）"><input {...FIELDS.addFish.sizeCm} aria-label="尺寸厘米" className={inputCls} type="number" step="0.5" value={sizeCm} onChange={(e) => setSizeCm(e.target.value)} placeholder="例如：26" /></Field>
          <Field label="重量（克，可不填）"><input {...FIELDS.addFish.weightG} aria-label="重量克" className={inputCls} type="number" value={weightG} onChange={(e) => setWeightG(e.target.value)} /></Field>
          <Field label="日期"><input {...FIELDS.addFish.caughtDate} aria-label="钓鱼日期" className={inputCls} type="date" value={caughtDate} onChange={(e) => setCaughtDate(e.target.value)} /></Field>
          <Field label="钓点"><input {...FIELDS.addFish.place} aria-label="钓点" className={inputCls} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="例如：河边回水湾" /></Field>
          <Field label="饵料"><input {...FIELDS.addFish.bait} aria-label="饵料" className={inputCls} value={bait} onChange={(e) => setBait(e.target.value)} placeholder="例如：红虫" /></Field>
          <div className="col-span-2">
            <span className={labelCls}>水槽里的颜色</span>
            <div className="flex flex-wrap gap-2">
              {FISH_COLORS.map((c) => (
                <button key={c} type="button" aria-label={`选择鱼颜色 ${c}`} aria-pressed={color === c} onClick={() => setColor(c)}
                  className={`h-10 w-10 rounded-full border-4 ${color === c ? "border-[var(--text)]" : "border-white/60"}`} style={{ background: c }} />
              ))}
              <span className="ml-1 self-center"><FishSvg color={color} size={64} /></span>
            </div>
          </div>
          <div className="col-span-2"><Field label="备注"><input {...FIELDS.addFish.note} aria-label="钓鱼备注" className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="天气、水情、放流还是带回家…" /></Field></div>
        </div>
        {formErr && <p role="alert" className="mt-2 text-sm text-red-600">{formErr}</p>}
        <button type="submit" className="mt-3 w-full rounded-full bg-[var(--water)] py-3 text-base font-extrabold text-white disabled:opacity-50 min-h-12" disabled={add.isPending}>
          {add.isPending ? "放鱼中…" : "放进水槽"}
        </button>
      </form>

      <div className="mt-4 space-y-2">
        {fish.map((f) => (
          <article key={f.id} className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
            <button type="button" aria-label={`在水槽中查看 ${f.species}`} onClick={() => setSelectedId(f.id)} className="shrink-0" style={{ minHeight: 0 }}>
              <FishSvg color={f.color} size={52} />
            </button>
            <div className="min-w-0 flex-1">
              <p className="font-bold leading-snug">{f.species} <span className="num">{f.sizeCm} cm</span>{f.weightG ? <span className="num text-sm font-normal text-[var(--dim)]"> · {f.weightG >= 1000 ? `${fmt(f.weightG / 1000, 2)} kg` : `${f.weightG} g`}</span> : null}{f.isExample ? <span className="text-sm font-normal text-[var(--dim)]"> · 示例</span> : null}</p>
              <p className="truncate text-sm text-[var(--dim)]">{f.caughtDate}{f.place ? ` · ${f.place}` : ""}{f.bait ? ` · ${f.bait}` : ""}{f.note ? ` · ${f.note}` : ""}</p>
            </div>
            <button type="button" aria-label={`删除 ${f.species} 记录`} className="shrink-0 rounded-full border border-[var(--border)] px-3 py-1.5 text-sm text-red-600 min-h-9" onClick={() => del.mutate(f.id)}>删除</button>
          </article>
        ))}
        {fish.length === 0 && <p className="rounded-3xl border border-dashed border-[var(--border)] p-6 text-center text-[var(--dim)]">暂无钓鱼记录。</p>}
      </div>
    </section>
  );
}
