import { useEffect, useMemo, useState } from "react";

const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000/usage";

const SORTABLE_COLUMNS = new Set(["report_name", "credits_used"]);
const DEFAULT_PAGE_SIZE = 10;

const parsePageParam = (search) => {
  const params = new URLSearchParams(search);
  const pageValue = Number.parseInt(params.get("page") || "1", 10);
  if (Number.isNaN(pageValue) || pageValue < 1) return 1;
  return pageValue;
};

const parseSortParam = (search) => {
  const params = new URLSearchParams(search);
  const sortParam = params.get("sort");
  if (!sortParam) return [];
  return sortParam
    .split(",")
    .map((entry) => {
      const [key, direction] = entry.split(":");
      if (!SORTABLE_COLUMNS.has(key)) return null;
      if (direction !== "asc" && direction !== "desc") return null;
      return { key, direction };
    })
    .filter(Boolean);
};

const buildSortParam = (sortConfig) =>
  sortConfig.map(({ key, direction }) => `${key}:${direction}`).join(",");

const formatTimestamp = (timestamp) => {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${day}-${month}-${year} ${hours}:${minutes}`;
};

const dateKeyFromTimestamp = (timestamp) => {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatDateLabel = (dateKey) => {
  const [year, month, day] = dateKey.split("-");
  return `${day}-${month}`;
};

const buildDateRange = (startKey, endKey) => {
  const start = new Date(`${startKey}T00:00:00Z`);
  const end = new Date(`${endKey}T00:00:00Z`);
  const range = [];
  for (
    let cursor = new Date(start);
    cursor <= end;
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  ) {
    const year = cursor.getUTCFullYear();
    const month = String(cursor.getUTCMonth() + 1).padStart(2, "0");
    const day = String(cursor.getUTCDate()).padStart(2, "0");
    range.push(`${year}-${month}-${day}`);
  }
  return range;
};

const compareReportNames = (left, right, direction) => {
  const leftName = (left.report_name || "").trim();
  const rightName = (right.report_name || "").trim();
  if (!leftName && !rightName) return 0;
  if (!leftName) return direction === "asc" ? -1 : 1;
  if (!rightName) return direction === "asc" ? 1 : -1;
  const result = leftName.localeCompare(rightName);
  return direction === "asc" ? result : -result;
};

const compareCredits = (left, right, direction) => {
  const leftValue = Number(left.credits_used);
  const rightValue = Number(right.credits_used);
  if (Number.isNaN(leftValue) && Number.isNaN(rightValue)) return 0;
  if (Number.isNaN(leftValue)) return 1;
  if (Number.isNaN(rightValue)) return -1;
  const result = leftValue - rightValue;
  return direction === "asc" ? result : -result;
};

const sortComparators = {
  report_name: compareReportNames,
  credits_used: compareCredits,
};

const toggleSort = (currentSort, key) => {
  const existingIndex = currentSort.findIndex((item) => item.key === key);
  if (existingIndex === -1) {
    return [...currentSort, { key, direction: "asc" }];
  }

  const existing = currentSort[existingIndex];
  if (existing.direction === "asc") {
    const updated = [...currentSort];
    updated[existingIndex] = { ...existing, direction: "desc" };
    return updated;
  }

  return currentSort.filter((item) => item.key !== key);
};

const sortIndicator = (sortConfig, key) => {
  const entry = sortConfig.find((item) => item.key === key);
  if (!entry) return "";
  return entry.direction === "asc" ? "^" : "v";
};

const normalizeCredits = (value) => {
  const parsed = Number(value);
  if (Number.isNaN(parsed)) return "0.00";
  return parsed.toFixed(2);
};

export default function App() {
  const [usage, setUsage] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sortConfig, setSortConfig] = useState(() =>
    parseSortParam(window.location.search),
  );
  const [page, setPage] = useState(() =>
    parsePageParam(window.location.search),
  );
  const pageSize = DEFAULT_PAGE_SIZE;

  useEffect(() => {
    let isMounted = true;
    const loadUsage = async () => {
      try {
        setLoading(true);
        const response = await fetch(API_URL);
        if (!response.ok) {
          throw new Error("Failed to load usage data.");
        }
        const payload = await response.json();
        if (isMounted) {
          setUsage(payload.usage || []);
        }
      } catch (err) {
        if (isMounted) {
          setError(err.message || "Something went wrong.");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadUsage();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sortParam = buildSortParam(sortConfig);
    if (sortParam) {
      params.set("sort", sortParam);
    } else {
      params.delete("sort");
    }
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    const query = params.toString();
    const nextUrl = query ? `${window.location.pathname}?${query}` : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }, [sortConfig, page, pageSize]);

  const usageWithIndex = useMemo(
    () => usage.map((item, index) => ({ ...item, originalIndex: index })),
    [usage],
  );

  const sortedUsage = useMemo(() => {
    if (!sortConfig.length) return usageWithIndex;
    const next = [...usageWithIndex];
    next.sort((left, right) => {
      for (const sortRule of sortConfig) {
        const comparator = sortComparators[sortRule.key];
        if (!comparator) continue;
        const result = comparator(left, right, sortRule.direction);
        if (result !== 0) return result;
      }
      return left.originalIndex - right.originalIndex;
    });
    return next;
  }, [usageWithIndex, sortConfig]);

  const totalPages = useMemo(() => {
    const pages = Math.ceil(sortedUsage.length / pageSize);
    return pages > 0 ? pages : 1;
  }, [sortedUsage.length, pageSize]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const pagedUsage = useMemo(() => {
    const start = (page - 1) * pageSize;
    return sortedUsage.slice(start, start + pageSize);
  }, [sortedUsage, page, pageSize]);

  const chartData = useMemo(() => {
    const totals = new Map();
    for (const item of usage) {
      const dateKey = dateKeyFromTimestamp(item.timestamp);
      if (!dateKey) continue;
      const current = totals.get(dateKey) || 0;
      totals.set(dateKey, current + Number(item.credits_used || 0));
    }
    const keys = [...totals.keys()].sort();
    if (!keys.length) return { bars: [], max: 0 };
    const dateRange = buildDateRange(keys[0], keys[keys.length - 1]);
    const bars = dateRange.map((dateKey) => ({
      dateKey,
      label: formatDateLabel(dateKey),
      total: totals.get(dateKey) || 0,
    }));
    const max = Math.max(...bars.map((bar) => bar.total), 0);
    return { bars, max };
  }, [usage]);

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Orbital Copilot</p>
          <h1>Credits Dashboard</h1>
          <p className="subtitle">
            View your current billing usage.
          </p>
        </div>
      </header>

      <section className="panel chart-panel">
        <div className="panel-header">
          <h2>Credits by Day</h2>
          <p>View credits on hover</p>
        </div>
        <div className="chart">
          {chartData.bars.length === 0 && !loading ? (
            <div className="empty-state">No data to chart yet.</div>
          ) : (
            chartData.bars.map((bar, index) => {
              const height = chartData.max
                ? Math.round((bar.total / chartData.max) * 100)
                : 0;
              return (
                <div className="bar-group" key={bar.dateKey}>
                  <div
                    className="bar"
                    style={{
                      height: `${height}%`,
                      "--delay": `${index * 35}ms`,
                    }}
                    title={`${bar.total.toFixed(2)} credits`}
                  />
                  <span className="bar-label">{bar.label}</span>
                </div>
              );
            })
          )}
        </div>
      </section>

      <section className="panel table-panel">
        <div className="panel-header">
          <h2>Usage Detail</h2>
          <p>
            Enable sorting for by clicking on{" "}
            <span className="info-highlight">Report Name</span> &amp;{" "}
            <span className="info-highlight">Credits Used</span>
          </p>
        </div>

        {loading ? (
          <div className="empty-state">Loading usage data...</div>
        ) : error ? (
          <div className="empty-state error">{error}</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Message ID</th>
                  <th>Timestamp</th>
                  <th>
                    <button
                      type="button"
                      className="sort-button"
                      onClick={() =>
                        setSortConfig((current) =>
                          toggleSort(current, "report_name"),
                        )
                      }
                    >
                      Report Name
                      <span className="sort-indicator">
                        {sortIndicator(sortConfig, "report_name")}
                      </span>
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      className="sort-button"
                      onClick={() =>
                        setSortConfig((current) =>
                          toggleSort(current, "credits_used"),
                        )
                      }
                    >
                      Credits Used
                      <span className="sort-indicator">
                        {sortIndicator(sortConfig, "credits_used")}
                      </span>
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pagedUsage.map((item, index) => (
                  <tr
                    key={item.message_id ?? index}
                    className="data-row"
                    style={{ "--delay": `${index * 30}ms` }}
                  >
                    <td>{item.message_id}</td>
                    <td>{formatTimestamp(item.timestamp)}</td>
                    <td>{item.report_name || ""}</td>
                    <td className="credits-cell">
                      {normalizeCredits(item.credits_used)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="table-footer">
              <div className="pagination">
                <button
                  type="button"
                  className="page-button"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page === 1}
                >
                  Prev
                </button>
                <span className="page-status">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  className="page-button"
                  onClick={() =>
                    setPage((current) => Math.min(totalPages, current + 1))
                  }
                  disabled={page === totalPages}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
