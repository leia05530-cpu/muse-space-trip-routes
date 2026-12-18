import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const profile = sqliteTable("profile", {
  id: integer("id").primaryKey(),
  nickname: text("nickname").notNull().default(""),
  homeBase: text("home_base").notNull().default(""),
  tankL: real("tank_l").notNull().default(12),
  consumption: real("consumption").notNull().default(3.5),
  walkPref: text("walk_pref").notNull().default("公园绿荫"),
});

export const motoTrips = sqliteTable("moto_trips", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  startPlace: text("start_place").notNull().default(""),
  endPlace: text("end_place").notNull().default(""),
  distanceKm: real("distance_km").notNull(),
  tankL: real("tank_l").notNull(),
  consumption: real("consumption").notNull(),
  startFuelPct: real("start_fuel_pct").notNull().default(100),
  reserveL: real("reserve_l").notNull().default(1.5),
  avgSpeed: real("avg_speed").notNull().default(55),
  restEveryKm: real("rest_every_km").notNull().default(90),
  notes: text("notes").notNull().default(""),
  isExample: integer("is_example").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const walkRoutes = sqliteTable("walk_routes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  startPlace: text("start_place").notNull().default(""),
  theme: text("theme").notNull(),
  durationMin: integer("duration_min").notNull(),
  distanceKm: real("distance_km").notNull(),
  pace: text("pace").notNull().default("适中"),
  stopsJson: text("stops_json").notNull().default("[]"),
  favorite: integer("favorite").notNull().default(0),
  done: integer("done").notNull().default(0),
  isExample: integer("is_example").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const fishRecords = sqliteTable("fish_records", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  species: text("species").notNull(),
  sizeCm: real("size_cm").notNull(),
  weightG: real("weight_g"),
  caughtDate: text("caught_date").notNull(),
  place: text("place").notNull().default(""),
  bait: text("bait").notNull().default(""),
  color: text("color").notNull().default("#f97316"),
  note: text("note").notNull().default(""),
  isExample: integer("is_example").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
