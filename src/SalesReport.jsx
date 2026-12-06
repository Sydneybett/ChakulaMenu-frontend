import { savePdf } from "./savePdf";
import { useMemo, useState } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export default function SalesReport({ logs, staffList, menuList, sellerUser }) {
  const today = new Date().toISOString().slice(0, 10);
  const firstOfMonth = today.slice(0, 8) + "01";

  const [startDate, setStartDate] = useState(firstOfMonth);
  const [endDate, setEndDate] = useState(today);
  const [methodFilter, setMethodFilter] = useState("ALL");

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
      return true;
    });
  }, [logs, startDate, endDate, methodFilter]);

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
      s.mealsCount += qty;
      if (item.payment_method === "FREE") {
        s.freeValue += amt;
        return;
      }
      s.totalRevenue += amt;
      if (item.payment_method === "TILL") s.tillPaid += amt;
      if (item.payment_method === "CASH") s.cashPaid += amt;
      if (item.payment_method === "DEDUCTION") s.deductionTotal += amt;
      if (!item.is_paid) s.unpaidBalance += amt;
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
    doc.text("ChakulaMenu - Sales & M-Pesa Analytics Report", 14, 18);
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

    const rows = filteredLogs.map((item) => [
      item.date,
      item.staff_name || staffMap[item.staff] || `#${item.staff}`,
      item.food_item_name || item.food_name || menuMap[item.food_item] || `#${item.food_item}`,
      String(item.quantity),
      item.payment_method,
      item.is_paid ? "Paid" : "Unpaid",
      `${Number(item.total_amount || 0).toLocaleString()}/=`,
    ]);

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 8,
      head: [["Date", "Staff", "Food", "Qty", "Method", "Status", "Total"]],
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
          <h3 style={{ margin: 0 }}>Sales & M-Pesa Analytics</h3>
          <small style={{ color: "#4b5563" }}>Filter collections by date range and payment channel.</small>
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
