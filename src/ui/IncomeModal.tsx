"use client";

import { useState } from "react";
import { fmtKop, parseRubToKop, monthKey, sumIncomesMonth } from "../domain";
import { addIncome, deleteIncome, type AppState } from "../store";

function isoToday(): string {
  const p = (n: number) => (n < 10 ? "0" : "") + n;
  const t = new Date();
  return t.getFullYear() + "-" + p(t.getMonth() + 1) + "-" + p(t.getDate());
}

export default function IncomeModal({ st, apply, toast, onClose }: {
  st: AppState; apply: (next: AppState) => void; toast: (m: string) => void; onClose: () => void;
}) {
  const t = new Date();
  const key = monthKey(t.getFullYear(), t.getMonth());
  const list = st.incomes.filter(i => i.date.slice(0, 7) === key).sort((a, b) => (a.date < b.date ? 1 : -1));
  const total = sumIncomesMonth(st.incomes, t.getFullYear(), t.getMonth());

  const [addOpen, setAddOpen] = useState(false);
  const [date, setDate] = useState(isoToday());
  const [amt, setAmt] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [totalVal, setTotalVal] = useState(st.incomeKop !== null ? String(st.incomeKop / 100) : "");
  const [totalErr, setTotalErr] = useState("");

  const saveEntry = () => {
    const kop = parseRubToKop(amt);
    if (!(kop !== null && kop > 0)) { setErr("Напишите сумму"); return; }
    if (!date) { setErr("Поставьте дату поступления"); return; }
    apply(addIncome(st, { date, amountKop: kop, note: note.trim() || undefined }));
    setAmt(""); setNote(""); setErr(""); setAddOpen(false);
    toast("Поступление записано");
  };

  const saveTotal = () => {
    const kop = totalVal.trim() === "" ? null : parseRubToKop(totalVal);
    if (totalVal.trim() !== "" && !(kop !== null && kop > 0)) { setTotalErr("Похоже, это не число"); return; }
    apply({ ...st, incomeKop: kop });
    setTotalErr("");
    toast(kop ? "Общая сумма сохранена" : "Общая сумма убрана");
  };

  return (
    <div className="mask" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <h3>Доход · {t.getMonth() + 1 < 10 ? "0" : ""}{t.getMonth() + 1}/{t.getFullYear()}</h3>

        {list.length > 0 ? (
          <>
            <div className="row" style={{ marginBottom: 4 }}>
              <span className="k">Поступило за месяц</span>
              <b className="num" style={{ fontSize: 22 }}>{fmtKop(total)}</b>
            </div>
            <div className="card" style={{ boxShadow: "none", background: "#FAF7F2" }}>
              {list.map(i => (
                <div className="jrow" key={i.id}>
                  <span>
                    <b className="num">{fmtKop(i.amountKop)}</b>
                    {i.note ? <> <span className="mut sm">· {i.note}</span></> : null}
                    <br />
                    <span className="mut sm">{i.date.split("-").reverse().join(".")}</span>
                  </span>
                  <button className="linkbtn" onClick={() => { apply(deleteIncome(st, i.id)); toast("Поступление удалено"); }}>Удалить</button>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="mut sm">Поступления этого месяца ещё не расписаны. Добавляйте их по одному — общая сумма посчитается сама.</p>
        )}

        {addOpen ? (
          <>
            <div className="hr" />
            <label className="f">Когда поступило</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} />
            <label className="f">Сколько поступило, ₽</label>
            <input type="number" min={1} step="any" value={amt} onChange={e => setAmt(e.target.value)} placeholder="Например: 45 000" />
            <div className="err">{err}</div>
            <label className="f">Заметка (необязательно)</label>
            <input type="text" value={note} onChange={e => setNote(e.target.value)} placeholder="Например: зарплата" />
            <button className="btn" onClick={saveEntry}>Записать поступление</button>
            <button className="btn ghost" onClick={() => setAddOpen(false)}>Не добавлять</button>
          </>
        ) : (
          <button className="btn ghost" onClick={() => setAddOpen(true)}>+ Добавить поступление</button>
        )}

        <div className="hr" />
        <label className="f">Общая сумма за месяц, ₽ — если не расписываете по дням</label>
        <input type="number" min={0} step="any" value={totalVal} onChange={e => setTotalVal(e.target.value)} placeholder="Например: 130 000" />
        <div className="err">{totalErr}</div>
        <p className="mut sm">Расписанные поступления главнее этой суммы: они показываются, когда есть.</p>
        <button className="btn ghost" onClick={saveTotal}>Сохранить общую сумму</button>

        <button className="btn ghost" onClick={onClose}>Закрыть</button>
      </div>
    </div>
  );
}
