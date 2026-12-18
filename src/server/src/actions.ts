import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const profileOut = z.object({
  nickname: z.string(), homeBase: z.string(), tankL: z.number(),
  consumption: z.number(), walkPref: z.string(),
}).nullable();

const tripOut = z.object({
  id: z.number(), title: z.string(), startPlace: z.string(), endPlace: z.string(),
  distanceKm: z.number(), tankL: z.number(), consumption: z.number(),
  startFuelPct: z.number(), reserveL: z.number(), avgSpeed: z.number(),
  restEveryKm: z.number(), notes: z.string(), isExample: z.boolean(),
});
const stopOut = z.object({ name: z.string(), km: z.number(), tip: z.string() });
const walkOut = z.object({
  id: z.number(), title: z.string(), startPlace: z.string(), theme: z.string(),
  durationMin: z.number(), distanceKm: z.number(), pace: z.string(),
  stops: z.array(stopOut), favorite: z.boolean(), done: z.boolean(), isExample: z.boolean(),
});
const fishOut = z.object({
  id: z.number(), species: z.string(), sizeCm: z.number(), weightG: z.number().nullable(),
  caughtDate: z.string(), place: z.string(), bait: z.string(), color: z.string(),
  note: z.string(), isExample: z.boolean(),
});

const THEMES: Record<string, { spots: string[]; tips: string[] }> = {
  "河边微风": {
    spots: ["河堤入口", "亲水平台", "桥下阴凉处", "芦苇弯道", "观景台阶", "河畔长椅区", "小码头边"],
    tips: ["数一数水面有几种倒影", "在桥洞下听十秒回声", "找一块形状特别的石头拍照", "沿水边走一段不看手机的路", "看看云在水里走得多快"],
  },
  "公园绿荫": {
    spots: ["林荫主路", "大草坪边", "湖心亭外", "花坛转角", "老树长椅", "健身步道岔口", "小山坡顶"],
    tips: ["认出三种不同的叶子", "在大树下深呼吸十次", "找找有没有松鼠或鸟窝", "拍一张只有绿色的照片", "选一条没走过的小岔路"],
  },
  "老街小巷": {
    spots: ["巷口老招牌", "青砖墙转角", "小卖部前", "石板路中段", "老门楼下", "街心小广场", "手作小店门口"],
    tips: ["找一个最有年代感的招牌", "数一数这条巷子有几扇不同颜色的门", "闻一闻哪家店最香", "给一面旧墙拍张特写", "拐进一条看起来最安静的巷子"],
  },
  "夜景灯光": {
    spots: ["亮灯的街角", "霓虹招牌下", "天桥观景处", "夜市入口", "河边灯带", "广场喷泉边", "高楼灯光面"],
    tips: ["拍一张光影对比最强的照片", "找三种颜色的灯光", "在天桥上看一分钟车流", "数一数亮着窗户的楼层", "走一段只有路灯陪你的路"],
  },
  "咖啡面包": {
    spots: ["街角咖啡店", "面包房橱窗", "书店门口", "花店转角", "文创小店", "露天座位区", "甜品店招牌下"],
    tips: ["选一家店进去闻闻香气再决定买不买", "给橱窗里最想吃的那款拍照", "找一本封面好看的书翻两页", "挑一朵今天的花", "在露天座坐五分钟看人来人往"],
  },
  "随机漫游": {
    spots: ["第一个路口", "没去过的转角", "小广场", "树荫下", "桥边", "便利店前", "安静的支路"],
    tips: ["在路口用抛硬币决定方向", "跟着影子走一段", "找一个从没注意过的细节", "往声音更轻的方向走", "看到红色就转弯"],
  },
};
const DIRS = ["向东", "向南", "向西", "向北", "左转", "右转", "直行"];

function pick<T>(arr: T[]): T { return arr[Math.floor(Math.random() * arr.length)] as T; }
function shuffle<T>(arr: T[]): T[] { return [...arr].sort(() => Math.random() - 0.5); }

function makeWalk(theme: string, durationMin: number, pace: string) {
  const speed = pace === "慢悠悠" ? 3.4 : pace === "快步走" ? 5.6 : 4.5;
  const distanceKm = Math.round((durationMin / 60) * speed * 10) / 10;
  const pool = THEMES[theme] ?? (THEMES["随机漫游"] as { spots: string[]; tips: string[] });
  const count = durationMin <= 30 ? 3 : durationMin <= 60 ? 4 : 5;
  const spots = shuffle(pool.spots).slice(0, count);
  const tips = shuffle(pool.tips);
  const weights = spots.map(() => 0.6 + Math.random());
  const totalW = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  const stops = spots.map((name, i) => {
    acc += ((weights[i] ?? 1) / totalW) * distanceKm;
    return {
      name: `${pick(DIRS)} · ${name}`,
      km: Math.round(Math.min(acc, distanceKm) * 10) / 10,
      tip: tips[i % tips.length] ?? "停下来看看四周",
    };
  });
  const titles = [`${theme}小环线`, `${durationMin}分钟${theme}`, `今日${theme}漫步`, `${theme}探索线`];
  return { title: pick(titles), distanceKm, stops };
}

export const Actions = {
  getState: defineAction({
    description: "读取资料、摩托路线、散步路线与钓鱼记录。",
    request: z.object({}),
    response: z.object({
      profile: profileOut, trips: z.array(tripOut),
      walks: z.array(walkOut), fish: z.array(fishOut),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [p] = await db.select().from(schema.profile).limit(1);
      const trips = await db.select().from(schema.motoTrips).orderBy(desc(schema.motoTrips.id));
      const walks = await db.select().from(schema.walkRoutes).orderBy(desc(schema.walkRoutes.id));
      const fish = await db.select().from(schema.fishRecords).orderBy(desc(schema.fishRecords.caughtDate), desc(schema.fishRecords.id));
      return {
        profile: p ? { nickname: p.nickname, homeBase: p.homeBase, tankL: p.tankL, consumption: p.consumption, walkPref: p.walkPref } : null,
        trips: trips.map((t) => ({ ...t, isExample: t.isExample === 1 })),
        walks: walks.map((w) => ({
          id: w.id, title: w.title, startPlace: w.startPlace, theme: w.theme,
          durationMin: w.durationMin, distanceKm: w.distanceKm, pace: w.pace,
          stops: JSON.parse(w.stopsJson) as { name: string; km: number; tip: string }[],
          favorite: w.favorite === 1, done: w.done === 1, isExample: w.isExample === 1,
        })),
        fish: fish.map((f) => ({ ...f, isExample: f.isExample === 1 })),
      };
    },
  }),

  saveProfile: defineAction({
    description: "保存首次自填的个人出行资料。",
    request: z.object({
      nickname: z.string().trim().max(30), homeBase: z.string().trim().max(60),
      tankL: z.number().min(2).max(40), consumption: z.number().min(0.5).max(15),
      walkPref: z.string().trim().min(1).max(20),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.insert(schema.profile).values({ id: 1, ...args })
        .onConflictDoUpdate({ target: schema.profile.id, set: args });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addTrip: defineAction({
    description: "新增一条摩托路线并保存油耗参数。",
    request: z.object({
      title: z.string().trim().min(1).max(60), startPlace: z.string().trim().max(60),
      endPlace: z.string().trim().max(60), distanceKm: z.number().min(1).max(5000),
      tankL: z.number().min(2).max(40), consumption: z.number().min(0.5).max(15),
      startFuelPct: z.number().min(10).max(100), reserveL: z.number().min(0).max(10),
      avgSpeed: z.number().min(10).max(120), restEveryKm: z.number().min(20).max(400),
      notes: z.string().trim().max(300),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.motoTrips).values(args).returning({ id: schema.motoTrips.id });
      ctx.invalidateQueries();
      return { id: row?.id ?? 0 };
    },
  }),

  deleteTrip: defineAction({
    description: "删除一条摩托路线。",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.motoTrips).where(eq(schema.motoTrips.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  generateWalk: defineAction({
    description: "按主题、时长和步速随机生成一条散步路线并保存。",
    request: z.object({
      startPlace: z.string().trim().max(60), theme: z.string().trim().min(1).max(20),
      durationMin: z.number().int().min(10).max(240), pace: z.string().trim().min(1).max(10),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const made = makeWalk(args.theme, args.durationMin, args.pace);
      const [row] = await db.insert(schema.walkRoutes).values({
        title: made.title, startPlace: args.startPlace, theme: args.theme,
        durationMin: args.durationMin, distanceKm: made.distanceKm, pace: args.pace,
        stopsJson: JSON.stringify(made.stops),
      }).returning({ id: schema.walkRoutes.id });
      ctx.invalidateQueries();
      return { id: row?.id ?? 0 };
    },
  }),

  toggleWalk: defineAction({
    description: "切换散步路线的收藏或完成状态。",
    request: z.object({ id: z.number().int(), field: z.enum(["favorite", "done"]), value: z.boolean() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const set = args.field === "favorite" ? { favorite: args.value ? 1 : 0 } : { done: args.value ? 1 : 0 };
      await db.update(schema.walkRoutes).set(set).where(eq(schema.walkRoutes.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteWalk: defineAction({
    description: "删除一条散步路线。",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.walkRoutes).where(eq(schema.walkRoutes.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addFish: defineAction({
    description: "新增一条钓鱼记录，鱼会游进水槽。",
    request: z.object({
      species: z.string().trim().min(1).max(30), sizeCm: z.number().min(1).max(300),
      weightG: z.number().min(1).max(100000).nullable(),
      caughtDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      place: z.string().trim().max(60), bait: z.string().trim().max(40),
      color: z.string().trim().min(1).max(20), note: z.string().trim().max(300),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.fishRecords).values(args).returning({ id: schema.fishRecords.id });
      ctx.invalidateQueries();
      return { id: row?.id ?? 0 };
    },
  }),

  deleteFish: defineAction({
    description: "删除一条钓鱼记录。",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.fishRecords).where(eq(schema.fishRecords.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  loadExample: defineAction({
    description: "载入示例路线与钓鱼记录，可随时清空。",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.motoTrips).where(eq(schema.motoTrips.isExample, 1));
      if (existing.length === 0) {
        await db.insert(schema.motoTrips).values({
          title: "示例 · 山路小环线", startPlace: "城东出发", endPlace: "湖边营地",
          distanceKm: 286, tankL: 12, consumption: 3.6, startFuelPct: 100,
          reserveL: 1.5, avgSpeed: 52, restEveryKm: 85,
          notes: "示例数据，换成你自己的路线后可一键清空。", isExample: 1,
        });
        const made = makeWalk("河边微风", 45, "适中");
        await db.insert(schema.walkRoutes).values({
          title: "示例 · 河边微风小环线", startPlace: "小区门口", theme: "河边微风",
          durationMin: 45, distanceKm: made.distanceKm, pace: "适中",
          stopsJson: JSON.stringify(made.stops), isExample: 1,
        });
        const today = new Date().toISOString().slice(0, 10);
        await db.insert(schema.fishRecords).values([
          { species: "鲫鱼", sizeCm: 22, weightG: 380, caughtDate: today, place: "河边回水湾", bait: "红虫", color: "#f97316", note: "示例鱼", isExample: 1 },
          { species: "鲈鱼", sizeCm: 34, weightG: 720, caughtDate: today, place: "桥墩阴影处", bait: "软饵", color: "#22c55e", note: "示例鱼", isExample: 1 },
          { species: "白条", sizeCm: 14, weightG: 60, caughtDate: today, place: "亲水平台", bait: "面饵", color: "#38bdf8", note: "示例鱼", isExample: 1 },
        ]);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  clearExamples: defineAction({
    description: "清空全部示例数据，保留自己填写的内容。",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await db.batch([
        db.delete(schema.motoTrips).where(eq(schema.motoTrips.isExample, 1)),
        db.delete(schema.walkRoutes).where(eq(schema.walkRoutes.isExample, 1)),
        db.delete(schema.fishRecords).where(eq(schema.fishRecords.isExample, 1)),
      ]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  clearAll: defineAction({
    description: "清空全部路线与钓鱼记录。",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await db.batch([
        db.delete(schema.motoTrips),
        db.delete(schema.walkRoutes),
        db.delete(schema.fishRecords),
      ]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
