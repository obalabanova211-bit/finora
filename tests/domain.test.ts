import { describe, it, expect } from "vitest";
import {
  parseRubToKop, fmtKop, fmtKopExact, sumBalances,
  daysInMonth, payDateFor, monthKey, nextPayDate, monthsToEnd, endHuman, isEvent,
  paidInMonth, monthPayments, monthTotals, loadPercent, initialSince,
  sumIncomesMonth, monthIncome, type IncomeEntry,
  interestForMonth, splitPayment, applyPayment,
  simulateClose, endAtTempt, inferRateSot, effRate,
  payoffProgress, closeForecast, forecastList, forecastHorizons, balanceHistory,
  type Obligation, type JournalEntry,
} from "../src/domain";

const TODAY = new Date(2026, 10, 21); // 21 ноября 2026

describe("деньги", () => {
  it("парсинг рублей в копейки", () => {
    expect(parseRubToKop("17000")).toBe(1700000);
    expect(parseRubToKop("242 000,55")).toBe(24200055);
    expect(parseRubToKop("242000.55")).toBe(24200055);
    expect(parseRubToKop("-500")).toBe(-50000);
    expect(parseRubToKop("")).toBeNull();
    expect(parseRubToKop("abc")).toBeNull();
    expect(parseRubToKop(undefined)).toBeNull();
  });
  it("форматирование", () => {
    expect(fmtKop(24200000)).toBe("242 000 ₽");
    expect(fmtKop(-150000)).toBe("-1 500 ₽");
    expect(fmtKopExact(24200055)).toBe("242 000,55 ₽");
    expect(fmtKopExact(804650)).toBe("8 046,50 ₽");
  });
});

describe("правило конца месяца и даты", () => {
  it("31-е в феврале 2027 -> 28-е", () => expect(payDateFor(31, 2027, 1).getDate()).toBe(28));
  it("30-е в феврале 2028 (високосный) -> 29-е", () => expect(payDateFor(30, 2028, 1).getDate()).toBe(29));
  it("31-е в марте остаётся 31-м", () => expect(payDateFor(31, 2026, 2).getDate()).toBe(31));
  it("nextPayDate: 23-е впереди (21.11)", () => expect(nextPayDate({ day: 23 }, TODAY).getDate()).toBe(23));
  it("nextPayDate: 19-е прошло -> декабрь", () => expect(nextPayDate({ day: 19 }, TODAY).getMonth()).toBe(11));
  it("monthKey", () => expect(monthKey(2026, 10)).toBe("2026-11"));
  it("monthsToEnd: 2026-12 от ноября", () => expect(monthsToEnd("2026-12", TODAY)).toBe(1));
  it("monthsToEnd: 2029-01 от ноября 2026 = 26 мес", () => expect(monthsToEnd("2029-01", TODAY)).toBe(26));
  it("monthsToEnd: пусто", () => expect(monthsToEnd(null, TODAY)).toBe(0));
  it("endHuman", () => expect(endHuman("2029-01")).toBe("январь 2029"));
});

describe("платежи месяца", () => {
  const obs: Obligation[] = [
    { id: 1, name: "А", category: "к", day: 5,  payKop: 500000,  balanceKop: 9000000, rateSot: 1000, endMonth: null, event: null, status: "active" },
    { id: 2, name: "Б", category: "к", day: 27, payKop: 1100000, balanceKop: 8640000, rateSot: 2490, endMonth: null, event: null, status: "active" },
    { id: 3, name: "В", category: "к", day: 10, payKop: 300000,  balanceKop: 1000000, rateSot: null, endMonth: null, event: null, status: "active" },
    { id: 4, name: "Залог", category: "к", day: 1, payKop: null, balanceKop: 1500000, rateSot: null, endMonth: null, event: "съедут арендаторы", status: "active" },
    { id: 5, name: "Закрытое", category: "к", day: 7, payKop: 99000, balanceKop: 0, rateSot: null, endMonth: null, event: null, status: "closed" },
  ];
  const journal: JournalEntry[] = [
    { id: 101, obId: 1, date: "2026-11-05", amountKop: 500000, bodyKop: 425000 },
  ];
  const pays = monthPayments(obs, journal, 2026, 10, TODAY);

  it("по событию и закрытое не входят", () => expect(pays.length).toBe(3));
  it("порядок по датам", () => expect(pays.map(p => p.ob.id).join(",")).toBe("1,3,2"));
  it("оплачен", () => expect(pays[0]!.status).toBe("paid"));
  it("пропущен (10-е, сегодня 21-е)", () => expect(pays[1]!.status).toBe("missed"));
  it("предстоящий (27-е)", () => expect(pays[2]!.status).toBe("upcoming"));
  it("итоги месяца", () => {
    const tot = monthTotals(pays);
    expect(tot.sum).toBe(1900000);
    expect(tot.paidSum).toBe(500000);
    expect(tot.remainSum).toBe(1400000);
    expect(tot.missN).toBe(1);
  });
  it("нагрузка: 19 000 из 130 000", () => expect(loadPercent(pays, 13000000)).toBe(15));
  it("нагрузка: без дохода null", () => expect(loadPercent(pays, null)).toBeNull());
  it("сумма остатков (по событию входит, закрытое нет)", () => expect(sumBalances(obs)).toBe(20140000));
  it("paidInMonth суммирует записи за месяц", () => {
    expect(paidInMonth(obs[0]!, journal, 2026, 10)).toBe(500000);
    expect(paidInMonth(obs[0]!, journal, 2026, 9)).toBe(0);
    expect(paidInMonth(obs[1]!, journal, 2026, 10)).toBe(0);
  });
  it("isEvent", () => {
    expect(isEvent(obs[3]!)).toBe(true);
    expect(isEvent(obs[0]!)).toBe(false);
  });
});

describe("списание: сначала проценты", () => {
  it("проценты: карта 242 000 под 39,9%", () => expect(interestForMonth(24200000, 3990)).toBe(804650));
  it("проценты: 25 026 под 16,9%", () => expect(interestForMonth(2502600, 1690)).toBe(35245));
  it("проценты: без ставки 0", () => expect(interestForMonth(1000000, null)).toBe(0));
  it("расклад платежа", () => {
    const sp = splitPayment(2502600, 1690, 1337100);
    expect(sp.interestKop).toBe(35245);
    expect(sp.bodyKop).toBe(1301855);
    expect(sp.covers).toBe(true);
  });
  it("списание по карте", () => {
    const ap = applyPayment({ balanceKop: 24200000, rateSot: 3990 }, 1700000);
    expect(ap.newBalanceKop).toBe(23304650);
    expect(ap.bodyKop).toBe(895350);
    expect(ap.est).toBe(true);
  });
  it("списание без ставки: всё в тело", () => {
    const ap = applyPayment({ balanceKop: 500000, rateSot: null }, 200000);
    expect(ap.newBalanceKop).toBe(300000);
    expect(ap.est).toBe(false);
  });
});

describe("симуляция и оценка ставки", () => {
  it("412 000, 12,5%, 18 500/мес -> 26 мес", () => {
    const sim = simulateClose(41200000, 1250, 1850000);
    expect(sim?.months).toBe(26);
    expect(sim!.interestKop).toBeGreaterThan(5500000);
    expect(sim!.interestKop).toBeLessThan(6500000);
  });
  it("платёж меньше процентов -> null", () => expect(simulateClose(1000000, 6000, 4000)).toBeNull());
  it("оценка ставки: авто ~12,2-12,8%", () => {
    const ir = inferRateSot(41200000, 1850000, 26);
    expect(ir).toBeGreaterThanOrEqual(1220);
    expect(ir).toBeLessThanOrEqual(1280);
  });
  it("оценка ставки: рассрочка 0%", () => expect(inferRateSot(1650000, 550000, 3)).toBe(0));
  it("оценка ставки: не сходится -> -1", () => expect(inferRateSot(10000000, 100000, 50)).toBe(-1));
  it("effRate: оценка по графику", () => {
    const er = effRate({ balanceKop: 41200000, payKop: 1850000, rateSot: null, endMonth: "2029-01" }, TODAY);
    expect(er?.est).toBe(true);
    expect(er!.rateSot).toBeGreaterThanOrEqual(1220);
    expect(er!.rateSot).toBeLessThanOrEqual(1280);
  });
  it("effRate: явная ставка главнее", () => {
    const er = effRate({ balanceKop: 24200000, payKop: 1700000, rateSot: 3990, endMonth: null }, TODAY);
    expect(er).toEqual({ rateSot: 3990, est: false });
  });
  it("effRate: без данных null", () =>
    expect(effRate({ balanceKop: 1500000, payKop: null, rateSot: null, endMonth: null }, TODAY)).toBeNull());
  it("конец по темпу: 26 платежей от 19-х", () =>
    expect(endAtTempt({ day: 19, payKop: 1850000 }, 26)).toBe("января 2029"));
  it("daysInMonth февраль 2028", () => expect(daysInMonth(2028, 1)).toBe(29));
});

describe("частичные платежи", () => {
  const ob: Obligation = { id: 10, name: "Ч", category: "к", day: 25, payKop: 1500000, balanceKop: null, rateSot: null, endMonth: null, event: null, status: "active" };
  const jr: JournalEntry[] = [{ id: 201, obId: 10, date: "2026-11-20", amountKop: 500000 }];

  it("частичная оплата в текущем месяце -> partial", () => {
    const pays = monthPayments([ob], jr, 2026, 10, TODAY);
    expect(pays[0]!.status).toBe("partial");
    expect(pays[0]!.paidKop).toBe(500000);
    const tot = monthTotals(pays);
    expect(tot.paidSum).toBe(500000);
    expect(tot.remainSum).toBe(1000000);
    expect(tot.partialN).toBe(1);
    expect(tot.missN).toBe(0);
  });
  it("вторая часть закрывает месяц -> paid, без двойного учёта", () => {
    const jr2: JournalEntry[] = [...jr, { id: 202, obId: 10, date: "2026-11-24", amountKop: 1000000 }];
    const pays = monthPayments([ob], jr2, 2026, 10, TODAY);
    expect(pays[0]!.status).toBe("paid");
    expect(monthTotals(pays).paidSum).toBe(1500000);
    expect(monthTotals(pays).remainSum).toBe(0);
  });
  it("прошедший месяц с недоплатой -> missed, недоплата в остатке", () => {
    const ob2: Obligation = { ...ob, id: 11, day: 5 };
    const pays = monthPayments([ob2], [{ id: 203, obId: 11, date: "2026-11-05", amountKop: 500000 }], 2026, 10, TODAY);
    expect(pays[0]!.status).toBe("missed");
    const tot = monthTotals(pays);
    expect(tot.missN).toBe(1);
    expect(tot.remainSum).toBe(1000000);
    expect(tot.paidSum).toBe(500000);
  });
});

describe("доход по поступлениям", () => {
  const inc: IncomeEntry[] = [
    { id: 1, date: "2026-12-05", amountKop: 10000 },
    { id: 2, date: "2026-12-20", amountKop: 1000000, note: "перевод" },
    { id: 3, date: "2026-11-30", amountKop: 500000 },
  ];
  it("сумма поступлений месяца", () => {
    expect(sumIncomesMonth(inc, 2026, 11)).toBe(1010000);
    expect(sumIncomesMonth(inc, 2026, 9)).toBe(0);
  });
  it("расписанные поступления главнее общей суммы", () => {
    expect(monthIncome(inc, 13000000, 2026, 11)).toBe(1010000);
    expect(monthIncome(inc, 13000000, 2026, 9)).toBe(13000000); // месяц без расписки — общая сумма
    expect(monthIncome([], null, 2026, 11)).toBeNull();
  });
});

describe("начало учёта нового обязательства", () => {
  it("день платежа уже прошёл -> со следующего месяца", () => expect(initialSince(6, TODAY)).toBe("2026-12"));
  it("день ещё впереди -> с текущего месяца", () => expect(initialSince(25, TODAY)).toBe("2026-11"));
  it("месяцы до начала учёта не попадают в платежи и не считаются пропущенными", () => {
    const ob: Obligation = { id: 41, name: "Н", category: "к", day: 5, payKop: 1500000, balanceKop: 10000000, rateSot: null, endMonth: null, event: null, status: "active", since: "2026-12" };
    expect(monthPayments([ob], [], 2026, 10, TODAY)).toHaveLength(0); // ноябрь — до начала учёта
    const dec = monthPayments([ob], [], 2026, 11, TODAY);
    expect(dec).toHaveLength(1);
    expect(dec[0]!.status).toBe("upcoming");
  });
  it("без начала учёта — старое поведение", () => {
    const ob: Obligation = { id: 42, name: "Н", category: "к", day: 5, payKop: 1500000, balanceKop: 10000000, rateSot: null, endMonth: null, event: null, status: "active" };
    expect(monthPayments([ob], [], 2026, 10, TODAY)[0]!.status).toBe("missed");
    expect(monthKey(2026, 10)).toBe("2026-11");
  });
});

describe("прогресс погашения", () => {
  it("автокредит: выплачено 738 000 из 1 150 000 -> 64%", () => {
    const p = payoffProgress({ startKop: 115000000, balanceKop: 41200000 });
    expect(p!.paidKop).toBe(73800000);
    expect(p!.pct).toBe(64);
  });
  it("остаток больше первоначальной -> без отрицательных значений", () => {
    const p = payoffProgress({ startKop: 10000000, balanceKop: 12000000 });
    expect(p!.paidKop).toBe(0);
    expect(p!.pct).toBe(0);
  });
  it("без первоначальной суммы прогресса нет", () => {
    expect(payoffProgress({ startKop: null, balanceKop: 41200000 })).toBeNull();
    expect(payoffProgress({ startKop: 100, balanceKop: null })).toBeNull();
  });
});

describe("прогноз завершения", () => {
  const bank: Obligation = { id: 21, name: "Авто", category: "к", day: 19, payKop: 1850000, balanceKop: 41200000, rateSot: null, endMonth: "2029-01", event: null, status: "active" };
  const sim: Obligation = { id: 22, name: "Карта", category: "к", day: 23, payKop: 1700000, balanceKop: 24200000, rateSot: 3990, endMonth: null, event: null, status: "active" };
  const rassrochka: Obligation = { id: 23, name: "Телефон", category: "к", day: 12, payKop: 550000, balanceKop: 1650000, rateSot: 0, endMonth: null, event: null, status: "active" };
  const regular: Obligation = { id: 24, name: "Аренда", category: "к", day: 1, payKop: 3500000, balanceKop: null, rateSot: null, endMonth: null, event: null, status: "active" };

  it("по графику банка", () => {
    const fc = closeForecast(bank, TODAY);
    expect(fc).toEqual({ endKey: "2029-01", paymentsLeft: 26, est: false });
  });
  it("по текущему темпу с пометкой оценки", () => {
    const fc = closeForecast(sim, TODAY)!;
    expect(fc.est).toBe(true);
    expect(fc.paymentsLeft).toBeGreaterThan(15);
    expect(fc.paymentsLeft).toBeLessThan(26);
  });
  it("регулярный без остатка и event без прогноза", () => {
    expect(closeForecast(regular, TODAY)).toBeNull();
    expect(closeForecast({ ...sim, payKop: null }, TODAY)).toBeNull();
  });
  it("список отсортирован по месяцу закрытия", () => {
    const rows = forecastList([bank, sim, rassrochka, regular], TODAY);
    expect(rows[0]!.ob.id).toBe(23); // рассрочка ~3 платежа
    expect(rows.length).toBe(3);
  });
  it("горизонты 3/6/12 месяцев", () => {
    const hz = forecastHorizons([bank, sim, rassrochka, regular], [3, 6, 12], TODAY);
    expect(hz.map(h => h.months)).toEqual([3, 6, 12]);
    // рассрочка: последний платёж февраль 2027 — на границе горизонта 3 мес
    expect(hz[0]!.closingN).toBe(1);
    expect(hz[0]!.freedKop).toBe(550000);
    expect(hz[1]!.closingN).toBe(1); // к маю 2027 всё ещё только рассрочка
    expect(hz[2]!.closingN).toBe(1);
  });
});

describe("история изменения остатка", () => {
  it("точки от первоначального остатка к текущему", () => {
    const ob: Obligation = { id: 31, name: "И", category: "к", day: 5, payKop: 1500000, balanceKop: 30000000, rateSot: null, endMonth: null, event: null, status: "active" };
    const jr: JournalEntry[] = [
      { id: 301, obId: 31, date: "2026-10-05", amountKop: 1500000, bodyKop: 1500000 },
      { id: 302, obId: 31, date: "2026-11-05", amountKop: 1400000, bodyKop: 1400000 },
    ];
    const pts = balanceHistory(ob, jr)!;
    expect(pts.map(p => p.balanceKop)).toEqual([32900000, 31400000, 30000000]);
    expect(pts[2]!.date).toBe("2026-11-05");
  });
  it("без оплат в остатке истории нет", () => {
    const ob: Obligation = { id: 32, name: "И", category: "к", day: 5, payKop: 1500000, balanceKop: 30000000, rateSot: null, endMonth: null, event: null, status: "active" };
    expect(balanceHistory(ob, [])).toBeNull();
    expect(balanceHistory({ ...ob, balanceKop: null }, [{ id: 303, obId: 32, date: "2026-10-05", amountKop: 1500000, bodyKop: 1500000 }])).toBeNull();
  });
});
