import { savePdf } from "./savePdf";
import { useMemo, useState } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export default function SalesReport({
  logs,
  staffList,
  menuList,
  sellerUser,
  isBusy = false,
  onTogglePaid,
  onReversePayment,
  onEditMeal,
  onDeleteMeal,
}) {
  const today = new Date().toISOString().slice(0, 10);
  const firstOfMonth = today.slice(0, 8) + "01";

  const [startDate, setStartDate] = useState(firstOfMonth);
  const [endDate, setEndDate] = useState(today);
  const [methodFilter, setMethodFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchTerm, setSearchTerm] = useState("");

  const getLogPaid = (l) => {
    if (l.amount_paid !== undefined && l.amount_paid !== null) {
      const p = Number(l.amount_paid);
      if (p > 0 || !l.is_paid) return p;
    }
    return l.is_paid ? Number(l.total_amount || 0) : 0;
  };
  const getLogBalance = (l) => Math.max(Number(l.total_amount || 0) - getLogPaid(l), 0);

  const staffMap = useMemo(() => {
    const m = {};
    (staffList || []).forEach((s) => { m[s.id] = s.name; });
    return m;
  }, [staffList]);

  const menuMap = useMemo(() => {
    const m = {};
    (menuList || []).forEach((f) => { m[f.id] = f.name; });
    return m;
  }, [menuList]);

  const filteredLogs = useMemo(() => {
    return (logs || []).filter((item) => {
      if (startDate && item.date < startDate) return false;
      if (endDate && item.date > endDate) return false;
      if (methodFilter !== "ALL" && item.payment_method !== methodFilter) return false;
      const bal = getLogBalance(item);
      if (statusFilter === "UNPAID" && bal <= 0) return false;
      if (statusFilter === "PAID" && bal > 0) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const sName = (item.staff_name || staffMap[item.staff] || "").toLowerCase();
        const fName = (item.food_item_name || item.food_name || menuMap[item.food_item] || "").toLowerCase();
        if (!sName.includes(q) && !fName.includes(q)) return false;
      }
      return true;
    });
  }, [logs, startDate, endDate, methodFilter, statusFilter, searchTerm, staffMap, menuMap]);

  const stats = useMemo(() => {
    const s = {
      totalRevenue: 0,
      tillPaid: 0,
      cashPaid: 0,
      deductionTotal: 0,
      freeValue: 0,
      unpaidBalance: 0,
      mealsCount: 0,
    };
    filteredLogs.forEach((item) => {
      const amt = Number(item.total_amount || 0);
      const qty = Number(item.quantity || 1);
      const bal = getLogBalance(item);
      s.mealsCount += qty;
      if (item.payment_method === "FREE") {
        s.freeValue += amt;
        return;
      }
      s.totalRevenue += amt;
      if (item.payment_method === "TILL") s.tillPaid += amt;
      if (item.payment_method === "CASH") s.cashPaid += amt;
      if (item.payment_method === "DEDUCTION") s.deductionTotal += amt;
      s.unpaidBalance += bal;
    });
    return s;
  }, [filteredLogs]);

  const topItems = useMemo(() => {
    const counts = {};
    filteredLogs.forEach((item) => {
      const name = item.food_item_name || item.food_name || menuMap[item.food_item] || `Item #${item.food_item}`;
      if (!counts[name]) counts[name] = { name, qty: 0, total: 0 };
      counts[name].qty += Number(item.quantity || 1);
      counts[name].total += Number(item.total_amount || 0);
    });
    return Object.values(counts).sort((a, b) => b.total - a.total).slice(0, 5);
  }, [filteredLogs, menuMap]);

  const exportReportPDF = async () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text("ChakulaMenu - Sales & Audit Report", 14, 18);
    doc.setFontSize(10);
    doc.text(`Seller: ${sellerUser || "Seller"} | Period: ${startDate || "Start"} to ${endDate || "Today"}`, 14, 25);

    autoTable(doc, {
      startY: 31,
      head: [["Metric", "Amount (KES)"]],
      body: [
        ["Total Billable Sales", `${stats.totalRevenue.toLocaleString()}/=`],
        ["M-Pesa Till Total", `${stats.tillPaid.toLocaleString()}/=`],
        ["Cash Total", `${stats.cashPaid.toLocaleString()}/=`],
        ["Salary Deductions", `${stats.deductionTotal.toLocaleString()}/=`],
        ["Unpaid Balance", `${stats.unpaidBalance.toLocaleString()}/=`],
        ["Free Staff Meals Value", `${stats.freeValue.toLocaleString()}/=`],
      ],
    });

    const rows = filteredLogs.map((item) => {
      const paidAmt = getLogPaid(item);
      const balAmt = getLogBalance(item);
      return [
        item.date,
        item.staff_name || staffMap[item.staff] || `#${item.staff}`,
        item.food_item_name || item.food_name || menuMap[item.food_item] || `#${item.food_item}`,
        String(item.quantity),
        `${Number(item.total_amount || 0).toLocaleString()}/=`,
        `${paidAmt.toLocaleString()}/=`,
        `${balAmt.toLocaleString()}/=`,
        balAmt === 0 ? "Cleared" : paidAmt > 0 ? "Partial" : "Unpaid",
        item.paid_at ? new Date(item.paid_at).toLocaleString() : "-",
      ];
    });

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 8,
      head: [["Date", "Staff", "Food", "Qty", "Total", "Paid", "Balance", "Status", "Date Paid"]],
      body: rows,
    });

    await savePdf(doc, `ChakulaMenu_Report_${startDate}_to_${endDate}.pdf`);
  };

  const cardStyle = {
    padding: "12px",
    borderRadius: "10px",
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
  };

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "14px" }}>
        <div>
          <h3 style={{ margin: 0 }}>Sales, Audit Logs &amp; M-Pesa Analytics</h3>
          <small style={{ color: "#4b5563" }}>Complete meal logs, payment audit trail, and collections breakdown.</small>
        </div>
        <button type="button" onClick={exportReportPDF} style={{ background: "#15803d" }}>
          Download Report PDF
        </button>
      </div>

      <div className="grid" style={{ marginBottom: "16px" }}>
        <div>
          <label>From Date</label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div>
          <label>To Date</label>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
        <div>
          <label>Payment Channel</label>
          <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}>
            <option value="ALL">All Channels</option>
            <option value="TILL">M-Pesa Till</option>
            <option value="CASH">Cash</option>
            <option value="DEDUCTION">Salary Deduction</option>
            <option value="FREE">Free Staff Meal</option>
          </select>
        </div>
        <div>
          <label>Status</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Records</option>
            <option value="UNPAID">Uncleared / Partial</option>
            <option value="PAID">Cleared Only</option>
          </select>
        </div>
        <div>
          <label>Search Staff / Food</label>
          <input
            type="text"
            placeholder="Filter by name or food..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      <div className="grid" style={{ marginBottom: "18px" }}>
        <div style={cardStyle}>
          <small style={{ color: "#475569" }}>M-Pesa Till</small>
          <h3 style={{ margin: "4px 0 0", color: "#15803d" }}>{stats.tillPaid.toLocaleString()}/=</h3>
        </div>
        <div style={cardStyle}>
          <small style={{ color: "#475569" }}>Cash Collected</small>
          <h3 style={{ margin: "4px 0 0", color: "#0f172a" }}>{stats.cashPaid.toLocaleString()}/=</h3>
        </div>
        <div style={cardStyle}>
          <small style={{ color: "#475569" }}>Salary Deductions</small>
          <h3 style={{ margin: "4px 0 0", color: "#1d4ed8" }}>{stats.deductionTotal.toLocaleString()}/=</h3>
        </div>
        <div style={cardStyle}>
          <small style={{ color: "#475569" }}>Unpaid Balance</small>
          <h3 style={{ margin: "4px 0 0", color: "#b91c1c" }}>{stats.unpaidBalance.toLocaleString()}/=</h3>
        </div>
        <div style={cardStyle}>
          <small style={{ color: "#475569" }}>Total Billable Sales</small>
          <h3 style={{ margin: "4px 0 0", color: "#14532d" }}>{stats.totalRevenue.toLocaleString()}/=</h3>
        </div>
        <div style={cardStyle}>
          <small style={{ color: "#475569" }}>Meals Served ({stats.mealsCount})</small>
          <h3 style={{ margin: "4px 0 0", color: "#6b7280" }}>Free: {stats.freeValue.toLocaleString()}/=</h3>
        </div>
      </div>

      <h4 style={{ marginBottom: "8px" }}>All Meal Logs &amp; Audit Trail ({filteredLogs.length})</h4>
      <div style={{ overflowX: "auto", marginBottom: "22px" }}>
        <table>
          <thead>
            <tr>
              <th>Meal Date</th>
              <th>Staff</th>
              <th>Food</th>
              <th>Qty</th>
              <th>Total</th>
              <th>Paid</th>
              <th>Balance</th>
              <th>Method</th>
              <th>Status</th>
              <th>Date Paid &amp; Audit Details</th>
              <th>Edit / Delete</th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.length === 0 ? (
              <tr><td colSpan="11">No meal logs match the selected filters.</td></tr>
            ) : (
              filteredLogs.map((l) => {
                const paidAmt = getLogPaid(l);
                const balAmt = getLogBalance(l);
                const statusLabel = balAmt === 0 ? "Cleared" : paidAmt > 0 ? "Partial" : "Not Paid";
                const statusBg = balAmt === 0 ? "#dcfce7" : paidAmt > 0 ? "#fef9c3" : "#fee2e2";
                const statusColor = balAmt === 0 ? "#166534" : paidAmt > 0 ? "#854d0e" : "#991b1b";
                return (
                  <tr key={l.id}>
                    <td>{l.date}</td>
                    <td><strong>{l.staff_name || staffMap[l.staff]}</strong></td>
                    <td>{l.food_item_name || l.food_name || menuMap[l.food_item]}</td>
                    <td>{l.quantity}</td>
                    <td><strong>{l.total_amount}/=</strong></td>
                    <td style={{ color: "#15803d", fontWeight: 700 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <span>{paidAmt}/=</span>
                        {paidAmt > 0 && onReversePayment && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onReversePayment(l)}
                            style={{
                              padding: "2px 6px",
                              fontSize: "0.72rem",
                              background: "#fef2f2",
                              color: "#b91c1c",
                              border: "1px solid #fecaca",
                              borderRadius: "4px",
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                            title="Remove mistaken paid amount"
                          >
                            - Remove
                          </button>
                        )}
                      </div>
                    </td>
                    <td style={{ color: balAmt > 0 ? "#b91c1c" : "#15803d", fontWeight: 800 }}>{balAmt}/=</td>
                    <td>{l.payment_method}</td>
                    <td>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onTogglePaid && onTogglePaid(l)}
                        style={{ padding: "4px 10px", border: "none", borderRadius: "999px", fontWeight: 700, fontSize: "0.75rem", cursor: "pointer", background: statusBg, color: statusColor }}
                      >
                        {statusLabel}
                      </button>
                    </td>
                    <td style={{ fontSize: "0.75rem", whiteSpace: "pre-line", color: "#334155", minWidth: "180px" }}>
                      <div><strong>Recorded:</strong> {l.seller_name || "Cashier"} ({l.created_at ? new Date(l.created_at).toLocaleString() : "-"})</div>
                      {l.paid_at && <div style={{ color: "#15803d" }}><strong>Date Paid:</strong> {new Date(l.paid_at).toLocaleString()}</div>}
                      {l.audit_notes && <div style={{ color: "#0f172a", marginTop: "2px" }}>{l.audit_notes}</div>}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {onEditMeal && <button type="button" className="edit-btn" disabled={isBusy} onClick={() => onEditMeal(l)}>Edit</button>}
                      {onDeleteMeal && <button type="button" className="del-btn" disabled={isBusy} onClick={() => onDeleteMeal(l.id)}>Delete</button>}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <h4 style={{ marginBottom: "8px" }}>Top Selling Foods</h4>
      {topItems.length === 0 ? (
        <p style={{ color: "#6b7280" }}>No meals recorded in this date range.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid #e5e7eb" }}>
                <th style={{ padding: "8px" }}>Food Item</th>
                <th style={{ padding: "8px" }}>Portions Sold</th>
                <th style={{ padding: "8px" }}>Revenue</th>
              </tr>
            </thead>
            <tbody>
              {topItems.map((row) => (
                <tr key={row.name} style={{ borderBottom: "1px solid #e5e7eb" }}>
                  <td style={{ padding: "8px" }}><strong>{row.name}</strong></td>
                  <td style={{ padding: "8px" }}>{row.qty}</td>
                  <td style={{ padding: "8px" }}>{row.total.toLocaleString()}/=</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
