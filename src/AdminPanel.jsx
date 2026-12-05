import { useEffect, useState } from "react";
import axios from "axios";

export default function AdminPanel({ apiUrl, authHeaders, notify }) {
  const [sellers, setSellers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [filter, setFilter] = useState("pending");
  const [search, setSearch] = useState("");

  const fetchSellers = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${apiUrl}/admin/sellers/`, authHeaders);
      setSellers(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      notify(err.response?.data?.error || "Failed to load sellers.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSellers();
  }, []);

  const toggleApproval = async (seller, approve) => {
    const actionLabel = approve ? "approve" : "suspend";
    if (!window.confirm(`Are you sure you want to ${actionLabel} ${seller.full_name || seller.email}?`)) return;

    setBusyId(seller.user_id);
    try {
      await axios.post(
        `${apiUrl}/admin/sellers/${seller.user_id}/toggle/`,
        { approve },
        authHeaders
      );
      setSellers((prev) =>
        prev.map((item) =>
          item.user_id === seller.user_id ? { ...item, is_approved: approve } : item
        )
      );
      notify(approve ? `${seller.full_name} approved!` : `${seller.full_name} suspended.`);
    } catch (err) {
      notify(err.response?.data?.error || "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = sellers.filter((s) => !s.is_approved).length;
  const filteredSellers = sellers.filter((s) => {
    if (filter === "pending" && s.is_approved) return false;
    if (filter === "approved" && !s.is_approved) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (s.full_name || "").toLowerCase().includes(q) ||
      (s.email || "").toLowerCase().includes(q) ||
      (s.id_number || "").toLowerCase().includes(q) ||
      (s.phone_number || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "14px" }}>
        <div>
          <h3 style={{ margin: 0 }}>Seller Approvals ({pendingCount} Pending)</h3>
          <small style={{ color: "#4b5563" }}>Review seller ID details and approve accounts to allow login.</small>
        </div>
        <button type="button" className="secondary" disabled={loading} onClick={fetchSellers}>
          {loading ? "Refreshing..." : "Refresh List"}
        </button>
      </div>

      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
        <button
          type="button"
          className={filter === "pending" ? "" : "secondary"}
          onClick={() => setFilter("pending")}
        >
          Pending ({pendingCount})
        </button>
        <button
          type="button"
          className={filter === "approved" ? "" : "secondary"}
          onClick={() => setFilter("approved")}
        >
          Approved ({sellers.length - pendingCount})
        </button>
        <button
          type="button"
          className={filter === "all" ? "" : "secondary"}
          onClick={() => setFilter("all")}
        >
          All ({sellers.length})
        </button>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, ID, phone..."
          style={{ flex: "1 1 220px", margin: 0 }}
        />
      </div>

      {loading && sellers.length === 0 ? (
        <p>Loading seller accounts...</p>
      ) : filteredSellers.length === 0 ? (
        <p style={{ color: "#6b7280" }}>No sellers match this filter.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid #e5e7eb" }}>
                <th style={{ padding: "10px 8px" }}>Seller</th>
                <th style={{ padding: "10px 8px" }}>ID & Phone</th>
                <th style={{ padding: "10px 8px" }}>Gmail Status</th>
                <th style={{ padding: "10px 8px" }}>Account</th>
                <th style={{ padding: "10px 8px" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredSellers.map((s) => (
                <tr key={s.user_id} style={{ borderBottom: "1px solid #e5e7eb" }}>
                  <td style={{ padding: "10px 8px" }}>
                    <strong>{s.full_name || "—"}</strong>
                    <div style={{ fontSize: "0.85rem", color: "#4b5563" }}>{s.email}</div>
                  </td>
                  <td style={{ padding: "10px 8px", fontSize: "0.9rem" }}>
                    <div>ID: <strong>{s.id_number || "—"}</strong></div>
                    <div>Tel: {s.phone_number || "—"}</div>
                  </td>
                  <td style={{ padding: "10px 8px" }}>
                    <span
                      style={{
                        padding: "3px 8px",
                        borderRadius: "999px",
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        background: s.is_verified ? "#dcfce7" : "#fef3c7",
                        color: s.is_verified ? "#166534" : "#92400e",
                      }}
                    >
                      {s.is_verified ? "Verified" : "Unverified"}
                    </span>
                  </td>
                  <td style={{ padding: "10px 8px" }}>
                    <span
                      style={{
                        padding: "3px 8px",
                        borderRadius: "999px",
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        background: s.is_approved ? "#dbeafe" : "#fee2e2",
                        color: s.is_approved ? "#1e40af" : "#991b1b",
                      }}
                    >
                      {s.is_approved ? "Approved" : "Pending"}
                    </span>
                  </td>
                  <td style={{ padding: "10px 8px" }}>
                    {!s.is_approved ? (
                      <button
                        type="button"
                        disabled={busyId === s.user_id}
                        style={{ background: "#15803d" }}
                        onClick={() => toggleApproval(s, true)}
                      >
                        {busyId === s.user_id ? "Saving..." : "Approve"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="del-btn"
                        disabled={busyId === s.user_id}
                        onClick={() => toggleApproval(s, false)}
                      >
                        {busyId === s.user_id ? "Saving..." : "Suspend"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
