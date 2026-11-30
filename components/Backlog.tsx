"use client";
import { useState, type ReactNode } from "react";
import type { ViewItem } from "@/lib/types";
import { organize, type GroupBy, type SortBy } from "@/lib/organize";

/** Barra de agrupar/ordenar + lista. `render` desenha cada item; canMove só é true na ordem manual sem grupos. */
export function Backlog({
  items,
  render,
  empty,
}: {
  items: ViewItem[];
  render: (item: ViewItem, index: number, canMove: boolean) => ReactNode;
  empty?: ReactNode;
}) {
  const [groupBy, setGroupBy] = useState<GroupBy>("none");
  const [sortBy, setSortBy] = useState<SortBy>("manual");
  const groups = organize(items, groupBy, sortBy);
  const canMove = groupBy === "none" && sortBy === "manual";

  return (
    <>
      <div className="row toolbar">
        <label className="row" style={{ margin: 0 }}>
          Agrupar por
          <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
            <option value="none">Sem grupo</option>
            <option value="type">Tipo de item</option>
            <option value="parent">Pai (funcionalidade)</option>
          </select>
        </label>
        <label className="row" style={{ margin: 0 }}>
          Ordenar
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
            <option value="manual">Prioridade</option>
            <option value="key-asc">Key ↑ (crescente)</option>
            <option value="key-desc">Key ↓ (decrescente)</option>
          </select>
        </label>
      </div>
      {items.length === 0 && empty}
      {groups.map((g) => (
        <section key={g.label ?? "all"}>
          {g.label && (
            <h3 className="group">
              {g.label} <span className="badge">{g.items.length}</span>
            </h3>
          )}
          {g.items.map(({ item, index }) => (
            <div key={item.id}>{render(item, index, canMove)}</div>
          ))}
        </section>
      ))}
    </>
  );
}
