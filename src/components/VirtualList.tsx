import { useRef, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
export function VirtualList({
  count,
  render,
  header,
  label,
}: {
  count: number;
  render: (i: number) => ReactNode;
  header: ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count,
    getScrollElement: () => ref.current,
    estimateSize: () => 58,
    overscan: 12,
  });
  return (
    <div
      className="data-table"
      role="table"
      aria-label={label}
      aria-rowcount={count + 1}
    >
      <div role="rowgroup" className="table-header">
        {header}
      </div>
      <div className="table-scroll" tabIndex={0} ref={ref} role="rowgroup">
        <div style={{ height: virtual.getTotalSize(), position: "relative" }}>
          {virtual.getVirtualItems().map((row) => (
            <div
              key={row.key}
              className="virtual-row"
              style={{
                height: row.size,
                transform: `translateY(${row.start}px)`,
              }}
              role="row"
              aria-rowindex={row.index + 2}
            >
              {render(row.index)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
