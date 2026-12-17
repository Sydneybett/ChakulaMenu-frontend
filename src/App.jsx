import { savePdf } from "./savePdf";
import SalesReport from "./SalesReport";
import AdminPanel from "./AdminPanel";
import { useEffect, useState } from "react";
import axios from "axios";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("chakula_token") || "");
  const [sellerUser, setSellerUser] = useState(localStorage.getItem("chakula_user") || "");

  const [activeRequests, setActiveRequests] = useState(0);
  const [manualLoading, setManualLoading] = useState(false);
  const isBusy = activeRequests > 0 || manualLoading;

  const [authMode, setAuthMode] = useState("login");
  const [showPwd, setShowPwd] = useState(false);
  const [authMsg, setAuthMsg] = useState("");
  const [authError, setAuthError] = useState("");

  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [otpCode, setOtpCode] = useState("");

  const [isStaff, setIsStaff] = useState(() => localStorage.getItem("cm_is_staff") === "true");
  const [tab, setTab] = useState("log");
  const [toast, setToast] = useState("");
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [syncQueue, setSyncQueue] = useState(() => JSON.parse(localStorage.getItem("cm_sync_queue") || "[]"));
  const [staffList, setStaffList] = useState(() => JSON.parse(localStorage.getItem("cm_staff") || "[]"));
  const [menuList, setMenuList] = useState(() => JSON.parse(localStorage.getItem("cm_menu") || "[]"));
  const [logs, setLogs] = useState(() => JSON.parse(localStorage.getItem("cm_logs") || "[]"));

  const [searchTerm, setSearchTerm] = useState("");
  const [onlyUnpaid, setOnlyUnpaid] = useState(false);

  const today = new Date().toISOString().split("T")[0];
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [expandedAuditStaff, setExpandedAuditStaff] = useState(null);

  const [editingMealId, setEditingMealId] = useState(null);
  const [date, setDate] = useState(today);
  const [selectedStaff, setSelectedStaff] = useState("");
  const [selectedFood, setSelectedFood] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [isPaid, setIsPaid] = useState(false);

  const [editingStaffId, setEditingStaffId] = useState(null);
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffRole, setNewStaffRole] = useState("Staff");

  const [editingFoodId, setEditingFoodId] = useState(null);
  const [newFoodName, setNewFoodName] = useState("");
  const [newFoodPrice, setNewFoodPrice] = useState("");

  const authHeaders = { headers: { Authorization: `Token ${token}` }, timeout: 6000 };

  useEffect(() => {
    const reqId = axios.interceptors.request.use(
      (config) => {
        setActiveRequests((c) => c + 1);
        return config;
      },
      (error) => {
        setActiveRequests((c) => Math.max(0, c - 1));
        return Promise.reject(error);
      }
    );
    const resId = axios.interceptors.response.use(
      (response) => {
        setActiveRequests((c) => Math.max(0, c - 1));
        return response;
      },
      (error) => {
        setActiveRequests((c) => Math.max(0, c - 1));
        return Promise.reject(error);
      }
    );
    return () => {
      axios.interceptors.request.eject(reqId);
      axios.interceptors.response.eject(resId);
    };
  }, []);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const isNetworkErr = (err) => {
    if (!navigator.onLine) return true;
    if (!err) return true;
    if (err.offlineFallback) return true;
    if (!err.response) return true;
    if (err.code === "ERR_NETWORK" || err.code === "ECONNABORTED") return true;
    if (String(err.message || "").toLowerCase().includes("network")) return true;
    return false;
  };

  const enqueueSync = (action) => {
    setSyncQueue((prev) => {
      const next = [...prev, { id: Date.now() + Math.random(), ...action }];
      localStorage.setItem("cm_sync_queue", JSON.stringify(next));
      return next;
    });
  };

  const saveLocalCache = (nextStaff, nextMenu, nextLogs) => {
    if (nextStaff) {
      setStaffList(nextStaff);
      localStorage.setItem("cm_staff", JSON.stringify(nextStaff));
    }
    if (nextMenu) {
      setMenuList(nextMenu);
      localStorage.setItem("cm_menu", JSON.stringify(nextMenu));
    }
    if (nextLogs) {
      setLogs(nextLogs);
      localStorage.setItem("cm_logs", JSON.stringify(nextLogs));
    }
  };

  const syncOfflineQueue = async (silent = false) => {
    const currentQueue = JSON.parse(localStorage.getItem("cm_sync_queue") || "[]");
    if (!token || !navigator.onLine || currentQueue.length === 0) return;
    const remaining = [];
    const tempIdMap = {};

    for (const item of currentQueue) {
      try {
        let url = item.url;
        Object.entries(tempIdMap).forEach(([tmpId, realId]) => {
          url = url.replace(`/${tmpId}/`, `/${realId}/`);
        });
        if (item.method === "POST") {
          const res = await axios.post(`${API_URL}${url}`, item.payload, authHeaders);
          if (item.tempId && res.data?.id) tempIdMap[item.tempId] = res.data.id;
        } else if (item.method === "PATCH") {
          await axios.patch(`${API_URL}${url}`, item.payload, authHeaders);
        } else if (item.method === "DELETE") {
          if (!String(url).includes("temp_")) {
            await axios.delete(`${API_URL}${url}`, authHeaders);
          }
        }
      } catch (err) {
        if (isNetworkErr(err)) {
          remaining.push(item);
        }
      }
    }

    localStorage.setItem("cm_sync_queue", JSON.stringify(remaining));
    setSyncQueue(remaining);
    if (remaining.length < currentQueue.length) {
      await fetchAllData();
      if (!silent) notify(`Synced ${currentQueue.length - remaining.length} offline record(s) to server!`);
    }
  };

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      notify("Back online! Syncing offline records...");
      syncOfflineQueue(false);
    };
    const handleOffline = () => {
      setIsOnline(false);
      notify("Offline mode active — changes will save on phone & sync later.");
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    if (navigator.onLine && syncQueue.length > 0 && token) {
      syncOfflineQueue(true);
    }
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [token]);

  const switchAuthMode = (mode) => {
    setAuthMode(mode);
    setAuthError("");
    setAuthMsg("");
    setShowPwd(false);
  };

  const hashText = async (txt) => {
    try {
      if (window.crypto?.subtle) {
        const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(txt));
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
      }
    } catch (_) {}
    return btoa(unescape(encodeURIComponent(txt)));
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    setAuthError("");
    const cleanId = loginId.trim().toLowerCase();
    const pwdHash = await hashText(`${cleanId}:${password}`);

    try {
      if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
      const res = await axios.post(`${API_URL}/login/`, { username: loginId, password }, { timeout: 7000 });
      localStorage.setItem("chakula_token", res.data.token);
      localStorage.setItem("chakula_user", res.data.display_name);
      const staffFlag = Boolean(res.data.is_staff);
      localStorage.setItem("cm_is_staff", staffFlag ? "true" : "false");
      localStorage.setItem(
        "cm_offline_auth",
        JSON.stringify({
          loginId: cleanId,
          pwdHash,
          token: res.data.token,
          displayName: res.data.display_name,
          isStaff: staffFlag,
        })
      );
      setSellerUser(res.data.display_name);
      setIsStaff(staffFlag);
      setPassword("");
      setManualLoading(true);
      setAuthMsg("Login successful! Loading ChakulaMenu...");
      setTimeout(() => {
        setToken(res.data.token);
        setAuthMsg("");
        setManualLoading(false);
      }, 1000);
    } catch (err) {
      if (isNetworkErr(err)) {
        const saved = JSON.parse(localStorage.getItem("cm_offline_auth") || "null");
        if (saved && saved.loginId === cleanId && saved.pwdHash === pwdHash && saved.token) {
          localStorage.setItem("chakula_token", saved.token);
          localStorage.setItem("chakula_user", saved.displayName);
          localStorage.setItem("cm_is_staff", saved.isStaff ? "true" : "false");
          setSellerUser(saved.displayName);
          setIsStaff(Boolean(saved.isStaff));
          setPassword("");
          setToken(saved.token);
          notify("Logged in offline using saved device credentials!");
          return;
        }
        setAuthError("Offline: Connect data bundles once on this device to enable offline login for this account.");
        return;
      }
      if (err.response?.data?.needs_verification) {
        setEmail(err.response.data.email);
        setAuthMode("login");
        setAuthError("Please enter the verification code sent to your email.");
      } else {
        setAuthError(err.response?.data?.error || "Invalid login credentials.");
      }
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    setAuthError("");
    try {
      const res = await axios.post(`${API_URL}/register/`, {
        full_name: fullName, email, id_number: idNumber, phone_number: phoneNumber, password,
      });
      setAuthMsg(res.data.message);
      setPassword("");
      setAuthMode("login");
    } catch (err) {
      setAuthError(err.response?.data?.error || "Registration failed.");
    }
  };

  const handleVerifyEmail = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    setAuthError("");
    try {
      const res = await axios.post(`${API_URL}/verify-email/`, {
        email,
        code: otpCode,
        frontend_url: window.location.origin,
      });
      setOtpCode("");
      setLoginId(email);
      switchAuthMode("login");
      setAuthMsg(res.data.message);
    } catch (err) {
      setAuthError(err.response?.data?.error || "Invalid verification code.");
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    setAuthError("");
    try {
      const res = await axios.post(`${API_URL}/forgot-password/`, { email });
      setAuthMsg(res.data.message);
      setAuthMode("reset");
    } catch (err) {
      setAuthError(err.response?.data?.error || "Email not found.");
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    setAuthError("");
    try {
      const res = await axios.post(`${API_URL}/reset-password/`, { email, code: otpCode, new_password: password });
      setOtpCode("");
      setPassword("");
      setLoginId(email);
      switchAuthMode("login");
      setAuthMsg(res.data.message);
    } catch (err) {
      setAuthError(err.response?.data?.error || "Could not reset password.");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("cm_is_staff");
    setIsStaff(false);
    localStorage.removeItem("chakula_token");
    localStorage.removeItem("chakula_user");
    setToken("");
    setSellerUser("");
  };

  const fetchAllData = async () => {
    if (!token) return;
    try {
      const [sRes, mRes, lRes] = await Promise.all([
        axios.get(`${API_URL}/staff/`, authHeaders),
        axios.get(`${API_URL}/menu/`, authHeaders),
        axios.get(`${API_URL}/logs/`, authHeaders),
      ]);
      setStaffList(sRes.data);
      setMenuList(mRes.data);
      setLogs(lRes.data);
      localStorage.setItem("cm_staff", JSON.stringify(sRes.data));
      localStorage.setItem("cm_menu", JSON.stringify(mRes.data));
      localStorage.setItem("cm_logs", JSON.stringify(lRes.data));
      if (sRes.data.length > 0 && !selectedStaff) setSelectedStaff(sRes.data[0].id);
      if (mRes.data.length > 0 && !selectedFood) setSelectedFood(mRes.data[0].id);
    } catch (err) {
      if (err.response?.status === 401) handleLogout();
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("confirmed") === "1") {
      setAuthMsg("Gmail confirmation link verified! Your account is active—log in below.");
      window.history.replaceState({}, "", window.location.pathname);
    }
    fetchAllData();
  }, [token]);

  const loadingBadge = isBusy && (
    <div className="loading-pill">
      <span className="spinner"></span>
      <span>Loading...</span>
    </div>
  );

  const passwordInput = (labelText, placeholderText = "Enter password") => (
    <div style={{ marginBottom: "12px" }}>
      <label>{labelText}</label>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <input type={showPwd ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={placeholderText} style={{ paddingRight: "65px" }} required />
        <button type="button" onClick={() => setShowPwd(!showPwd)} style={{ position: "absolute", right: "8px", background: "transparent", border: "none", color: "#15803d", fontWeight: 700, fontSize: "0.8rem", cursor: "pointer" }}>
          {showPwd ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );

  if (!token) {
    return (
      <div className="login-wrapper">
        {loadingBadge}
        <img src="/float1.png" alt="Left Background" className="floating-pic floating-left" />
        <img src="/float2.png" alt="Right Background" className="floating-pic floating-right" />
        <div className="container" style={{ maxWidth: "430px", width: "100%", position: "relative", zIndex: 2 }}>
          <header style={{ justifyContent: "center", textAlign: "center", flexDirection: "column", gap: "8px" }}>
            <img src="/login-logo.png" alt="ChakulaMenu Logo" style={{ width: "82px", height: "82px", objectFit: "cover", borderRadius: "50%", border: "3px solid white" }} />
            <div><h1>ChakulaMenu</h1><small>Seller & Cashier Portal</small></div>
          </header>

          {authMode === "login" && (
            <form className="card" onSubmit={handleLogin}>
              <h3>Seller Login</h3>
              {authMsg && <div style={{ background: "#dcfce7", color: "#166534", padding: "10px", borderRadius: "8px", marginBottom: "10px", fontWeight: 700, textAlign: "center" }}>{authMsg}</div>}
              {authError && <p style={{ color: "#dc2626", fontSize: "0.85rem", fontWeight: 600 }}>{authError}</p>}
              <div style={{ marginBottom: "12px" }}><label>Email or Username</label><input type="text" value={loginId} onChange={(e) => setLoginId(e.target.value)} placeholder="seller@hotel.com" required /></div>
              {passwordInput("Password")}
              <div style={{ textAlign: "right", marginBottom: "8px" }}>
                <button type="button" disabled={isBusy} onClick={() => switchAuthMode("forgot")} style={{ background: "none", border: "none", color: "#14532d", fontWeight: 700, cursor: "pointer", fontSize: "0.85rem" }}>Forgot Password?</button>
              </div>
              <button type="submit" className="primary" style={{ marginTop: 0 }} disabled={isBusy}>{isBusy ? "Loading..." : "Login to Shift"}</button>
              <p style={{ textAlign: "center", marginTop: "14px", fontSize: "0.9rem", fontWeight: 600 }}>
                New seller? <button type="button" disabled={isBusy} onClick={() => switchAuthMode("register")} style={{ background: "none", border: "none", color: "#14532d", fontWeight: 800, cursor: "pointer" }}>Create Seller Account</button>
              </p>
                          <div data-brand="sds" style={{ marginTop: "16px", paddingTop: "12px", borderTop: "1.5px solid #cbd5e1", textAlign: "center", color: "#0f172a", fontSize: "0.88rem", lineHeight: "1.5" }}>
              <div style={{ fontWeight: 800, color: "#14532d" }}>Designed by Sydney Digital Solutions DSL</div>
              <div style={{ fontWeight: 700 }}>
                Tel: <a href="tel:0759766212" style={{ color: "#15803d", fontWeight: 900, textDecoration: "underline" }}>0759766212</a>
              </div>
            </div>
            </form>
          )}

          {authMode === "register" && (
            <form className="card" onSubmit={handleRegister}>
              <h3>Create Seller Account</h3>
              {authError && <p style={{ color: "#dc2626", fontSize: "0.85rem" }}>{authError}</p>}
              <div style={{ marginBottom: "10px" }}><label>Full Name</label><input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} required /></div>
              <div style={{ marginBottom: "10px" }}><label>Email Address</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
              <div className="grid" style={{ marginBottom: "10px" }}>
                <div><label>National ID No.</label><input type="text" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} required /></div>
                <div><label>Phone Number</label><input type="tel" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} required /></div>
              </div>
              {passwordInput("Create Password")}
              <button type="submit" className="primary" disabled={isBusy}>{isBusy ? "Loading..." : "Submit Registration"}</button>
              <p style={{ textAlign: "center", marginTop: "12px" }}><button type="button" disabled={isBusy} onClick={() => switchAuthMode("login")} style={{ background: "none", border: "none", color: "#14532d", fontWeight: 700, cursor: "pointer" }}>Back to Login</button></p>
            </form>
          )}

          {authMode === "verify" && (
            <form className="card" onSubmit={handleVerifyEmail}>
              <h3>Verify Your Email</h3>
              {authMsg && <p style={{ color: "#15803d", fontSize: "0.85rem" }}>{authMsg}</p>}
              {authError && <p style={{ color: "#dc2626", fontSize: "0.85rem" }}>{authError}</p>}
              <div style={{ marginBottom: "12px" }}><label>6-Digit Verification Code</label><input type="text" maxLength="6" value={otpCode} onChange={(e) => setOtpCode(e.target.value)} required /></div>
              <button type="submit" className="primary" disabled={isBusy}>{isBusy ? "Loading..." : "Verify & Send Confirmation Link"}</button>
            </form>
          )}

          {authMode === "forgot" && (
            <form className="card" onSubmit={handleForgotPassword}>
              <h3>Forgot Password</h3>
              {authError && <p style={{ color: "#dc2626", fontSize: "0.85rem" }}>{authError}</p>}
              <div style={{ marginBottom: "12px" }}><label>Email Address</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
              <button type="submit" className="primary" disabled={isBusy}>{isBusy ? "Loading..." : "Send Reset Code"}</button>
              <p style={{ textAlign: "center", marginTop: "12px" }}><button type="button" disabled={isBusy} onClick={() => switchAuthMode("login")} style={{ background: "none", border: "none", color: "#14532d", fontWeight: 700, cursor: "pointer" }}>Back to Login</button></p>
            </form>
          )}

          {authMode === "reset" && (
            <form className="card" onSubmit={handleResetPassword}>
              <h3>Reset Password</h3>
              {authMsg && <p style={{ color: "#15803d", fontSize: "0.85rem" }}>{authMsg}</p>}
              {authError && <p style={{ color: "#dc2626", fontSize: "0.85rem" }}>{authError}</p>}
              <div style={{ marginBottom: "12px" }}><label>6-Digit Email Code</label><input type="text" maxLength="6" value={otpCode} onChange={(e) => setOtpCode(e.target.value)} required /></div>
              {passwordInput("New Password", "Enter new password")}
              <button type="submit" className="primary" disabled={isBusy}>{isBusy ? "Loading..." : "Save New Password"}</button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const currentFood = menuList.find((i) => i.id === Number(selectedFood));
  const currentRate = currentFood ? Number(currentFood.price) : 0;
  const totalAmount = currentRate * Number(quantity || 0);

  const getLogPaid = (l) => {
    if (l.amount_paid !== undefined && l.amount_paid !== null) {
      const p = Number(l.amount_paid);
      if (p > 0 || !l.is_paid) return p;
    }
    return l.is_paid ? Number(l.total_amount) : 0;
  };
  const getLogBalance = (l) => Math.max(Number(l.total_amount) - getLogPaid(l), 0);

  const unclearedLogs = logs.filter((l) => getLogBalance(l) > 0);
  const clearedLogs = logs.filter((l) => getLogBalance(l) === 0);

  const filteredLogs = unclearedLogs.filter((l) => {
    return l.staff_name.toLowerCase().includes(searchTerm.toLowerCase()) || l.food_name.toLowerCase().includes(searchTerm.toLowerCase());
  });

  const filteredClearedLogs = clearedLogs.filter((l) => {
    return l.staff_name.toLowerCase().includes(searchTerm.toLowerCase()) || l.food_name.toLowerCase().includes(searchTerm.toLowerCase());
  });

  const clearedByDateGroups = (() => {
    const groups = {};
    filteredClearedLogs.forEach((l) => {
      const clearIso = l.paid_at || l.created_at || l.date;
      const dObj = new Date(clearIso);
      const dateKey = !Number.isNaN(dObj.getTime())
        ? dObj.toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" })
        : String(l.date);
      const dateLabel = !Number.isNaN(dObj.getTime())
        ? dObj.toLocaleDateString("en-KE", {
            timeZone: "Africa/Nairobi",
            weekday: "long",
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : String(l.date);
      const timeLabel = !Number.isNaN(dObj.getTime())
        ? dObj.toLocaleTimeString("en-KE", {
            timeZone: "Africa/Nairobi",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "--:--";
      if (!groups[dateKey]) {
        groups[dateKey] = { dateKey, dateLabel, totalPaid: 0, items: [] };
      }
      groups[dateKey].totalPaid += getLogPaid(l);
      groups[dateKey].items.push({ ...l, _timeLabel: timeLabel, _sortTs: dObj.getTime() || 0 });
    });
    return Object.values(groups)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .map((g) => ({
        ...g,
        items: g.items.sort((a, b) => b._sortTs - a._sortTs),
      }));
  })();


  const monthLogs = logs.filter((l) => l.date.startsWith(selectedMonth));
  const staffTotalsMap = {};
  const ensureStaffEntry = (name) => {
    if (!staffTotalsMap[name]) {
      staffTotalsMap[name] = {
        name,
        qty: 0,
        paid: 0,
        unpaid: 0,
        total: 0,
        priorUnpaid: 0,
        allTimeUnpaid: 0,
        allTimePaid: 0,
        allTimeTotal: 0,
        creditBalance: 0,
        entries: [],
      };
    }
  };

  logs.forEach((l) => {
    const paidAmt = getLogPaid(l);
    const balAmt = getLogBalance(l);
    const totAmt = Number(l.total_amount || 0);
    if (l.date.startsWith(selectedMonth) || balAmt > 0 || paidAmt > 0) {
      ensureStaffEntry(l.staff_name);
      staffTotalsMap[l.staff_name].allTimeTotal += totAmt;
      staffTotalsMap[l.staff_name].allTimePaid += paidAmt;
      const net = staffTotalsMap[l.staff_name].allTimeTotal - staffTotalsMap[l.staff_name].allTimePaid;
      staffTotalsMap[l.staff_name].allTimeUnpaid = Math.max(net, 0);
      staffTotalsMap[l.staff_name].creditBalance = Math.max(-net, 0);
      if (!l.date.startsWith(selectedMonth) && (balAmt > 0 || paidAmt > 0)) {
        staffTotalsMap[l.staff_name].priorUnpaid += balAmt;
        staffTotalsMap[l.staff_name].entries.push(l);
      }
    }
  });

  monthLogs.forEach((l) => {
    ensureStaffEntry(l.staff_name);
    const amt = Number(l.total_amount);
    const paidAmt = getLogPaid(l);
    const balAmt = getLogBalance(l);
    staffTotalsMap[l.staff_name].qty += Number(l.quantity);
    staffTotalsMap[l.staff_name].total += amt;
    staffTotalsMap[l.staff_name].paid += paidAmt;
    staffTotalsMap[l.staff_name].unpaid += balAmt;
    staffTotalsMap[l.staff_name].entries.push(l);
  });
  const staffSummaryRows = Object.values(staffTotalsMap).sort((a, b) => b.total - a.total);
  const activeStaffRows = staffSummaryRows.filter((r) => r.allTimeUnpaid > 0);
  const clearedStaffRows = staffSummaryRows.filter((r) => r.allTimeUnpaid === 0 && r.entries.length > 0);
  const allClearedMap = {};
  logs.forEach((l) => {
    const paidAmt = getLogPaid(l);
    const balAmt = getLogBalance(l);
    if (!allClearedMap[l.staff_name]) {
      allClearedMap[l.staff_name] = {
        name: l.staff_name,
        qty: 0,
        paid: 0,
        unpaid: 0,
        total: 0,
        priorUnpaid: 0,
        allTimeUnpaid: 0,
        allTimePaid: 0,
        creditBalance: 0,
        entries: [],
      };
    }
    allClearedMap[l.staff_name].qty += Number(l.quantity);
    allClearedMap[l.staff_name].total += Number(l.total_amount);
    allClearedMap[l.staff_name].paid += paidAmt;
    allClearedMap[l.staff_name].unpaid += balAmt;
    allClearedMap[l.staff_name].allTimePaid += paidAmt;
    const cNet = allClearedMap[l.staff_name].total - allClearedMap[l.staff_name].allTimePaid;
    allClearedMap[l.staff_name].allTimeUnpaid = Math.max(cNet, 0);
    allClearedMap[l.staff_name].creditBalance = Math.max(-cNet, 0);
    allClearedMap[l.staff_name].entries.push(l);
  });
  const allClearedClients = Object.values(allClearedMap)
    .filter((r) => r.allTimeUnpaid === 0 && r.entries.length > 0)
    .sort((a, b) => b.total - a.total);
  const monthCumulativeTotal = staffSummaryRows.reduce((s, r) => s + r.total, 0);
  const monthPaidTotal = staffSummaryRows.reduce((s, r) => s + r.paid, 0);
  const monthUnpaidTotal = staffSummaryRows.reduce((s, r) => s + r.unpaid, 0);

  const monthlyHistoryMap = {};
  logs.forEach((l) => {
    const mKey = l.date.slice(0, 7);
    if (!monthlyHistoryMap[mKey]) monthlyHistoryMap[mKey] = { month: mKey, items: 0, paid: 0, unpaid: 0, cumulative: 0 };
    const amt = Number(l.total_amount);
    const paidAmt = getLogPaid(l);
    const balAmt = getLogBalance(l);
    monthlyHistoryMap[mKey].items += Number(l.quantity);
    monthlyHistoryMap[mKey].cumulative += amt;
    monthlyHistoryMap[mKey].paid += paidAmt;
    monthlyHistoryMap[mKey].unpaid += balAmt;
  });
  const monthlyHistoryRows = Object.values(monthlyHistoryMap).sort((a, b) => b.month.localeCompare(a.month));

  const resetMealForm = () => {
    setEditingMealId(null);
    setDate(today);
    setQuantity(1);
    setPaymentMethod("CASH");
    setIsPaid(false);
  };

  const handleLogMeal = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    if (!selectedStaff || !selectedFood) return alert("Add staff and food items first.");
    const staffObj = staffList.find((s) => s.id === Number(selectedStaff));
    const foodObj = menuList.find((m) => m.id === Number(selectedFood));
    const calcTotal = Number(quantity) * currentRate;
    const existingCredit = !editingMealId && staffObj ? (allClearedMap[staffObj.name]?.creditBalance || staffTotalsMap[staffObj.name]?.creditBalance || 0) : 0;
    const creditApplied = !editingMealId && !isPaid && existingCredit > 0 ? Math.min(existingCredit, calcTotal) : 0;
    const autoCleared = isPaid || (creditApplied >= calcTotal && calcTotal > 0);
    const payload = {
      date,
      staff: Number(selectedStaff),
      food_item: Number(selectedFood),
      quantity: Number(quantity),
      rate: currentRate,
      payment_method: paymentMethod,
      is_paid: autoCleared,
      ...(creditApplied > 0 ? {
        amount_paid: creditApplied,
        audit_notes: `[${new Date().toLocaleString()}] Auto-applied ${creditApplied}/= from overpayment credit`,
      } : {}),
    };

    if (editingMealId) {
      try {
        if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
        await axios.patch(`${API_URL}/logs/${editingMealId}/`, payload, authHeaders);
        notify("Meal record updated!");
        resetMealForm();
        fetchAllData();
      } catch (err) {
        if (!isNetworkErr(err)) throw err;
        const updatedLogs = logs.map((l) =>
          l.id === editingMealId
            ? {
                ...l,
                ...payload,
                staff_name: staffObj?.name || l.staff_name,
                food_name: foodObj?.name || l.food_name,
                total_amount: calcTotal,
                amount_paid: isPaid ? calcTotal : Math.min(Number(l.amount_paid || 0), calcTotal),
              }
            : l
        );
        saveLocalCache(null, null, updatedLogs);
        enqueueSync({ method: "PATCH", url: `/logs/${editingMealId}/`, payload });
        resetMealForm();
        notify("Saved offline! Will sync when bundles return.");
      }
    } else {
      try {
        if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
        await axios.post(`${API_URL}/logs/`, payload, authHeaders);
        notify("Meal saved!");
        resetMealForm();
        fetchAllData();
      } catch (err) {
        if (!isNetworkErr(err)) throw err;
        const tempId = `temp_${Date.now()}`;
        const localRecord = {
          id: tempId,
          ...payload,
          staff_name: staffObj?.name || "Staff",
          food_name: foodObj?.name || "Food",
          total_amount: calcTotal,
          amount_paid: isPaid ? calcTotal : 0,
          balance: isPaid ? 0 : calcTotal,
          paid_at: isPaid ? new Date().toISOString() : null,
          audit_notes: "[Offline entry - pending sync]",
          seller_name: sellerUser,
          created_at: new Date().toISOString(),
        };
        saveLocalCache(null, null, [localRecord, ...logs]);
        enqueueSync({ method: "POST", url: "/logs/", payload, tempId });
        resetMealForm();
        notify("Saved offline on phone! Will auto-sync when online.");
      }
    }
  };

  const startEditMeal = (log) => {
    setEditingMealId(log.id);
    setDate(log.date);
    setSelectedStaff(log.staff);
    setSelectedFood(log.food_item);
    setQuantity(log.quantity);
    setPaymentMethod(log.payment_method);
    setIsPaid(log.is_paid);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const togglePaidStatus = async (log) => {
    if (isBusy) return;
    const nextPaid = !log.is_paid;
    const nextAmountPaid = nextPaid ? Number(log.total_amount) : 0;
    const stamp = new Date().toLocaleString();
    const noteLine = `[${stamp}] ${nextPaid ? `Cleared ${log.total_amount}/=` : "Reverted to Unpaid"} by ${sellerUser}`;
    const nextNotes = log.audit_notes ? `${log.audit_notes}\n${noteLine}` : noteLine;
    const patchData = { is_paid: nextPaid, amount_paid: nextAmountPaid, audit_notes: nextNotes };
    try {
      if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
      await axios.patch(`${API_URL}/logs/${log.id}/`, patchData, authHeaders);
      await fetchAllData();
      notify(nextPaid ? "Marked Paid" : "Marked Not Paid");
    } catch (err) {
      if (!isNetworkErr(err)) throw err;
      const updated = logs.map((item) =>
        item.id === log.id
          ? { ...item, ...patchData, paid_at: nextPaid ? new Date().toISOString() : null }
          : item
      );
      saveLocalCache(null, null, updated);
      enqueueSync({ method: "PATCH", url: `/logs/${log.id}/`, payload: patchData });
      notify(`${nextPaid ? "Marked Paid" : "Marked Not Paid"} (Offline — queued to sync)`);
    }
  };

  const recordStaffPayment = async (staffName, totalUnpaid) => {
    if (isBusy || totalUnpaid <= 0) return;
    const input = window.prompt(
      `${staffName} owes ${totalUnpaid}/=.\nEnter amount paid now (e.g. 50 for partial payment, or ${totalUnpaid} to clear all):`,
      String(totalUnpaid)
    );
    if (input === null) return;
    const cleaned = String(input).replace(/[^0-9.]/g, "");
    const amountPaidNow = Number(cleaned);
    if (!Number.isFinite(amountPaidNow) || amountPaidNow <= 0 || amountPaidNow > totalUnpaid) {
      return alert(`Amount cannot exceed the total debt of ${totalUnpaid}/=. Enter any amount from 1 up to ${totalUnpaid}.`);
    }

    const unpaidLogs = logs
      .filter((l) => l.staff_name === staffName && getLogBalance(l) > 0)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

    let remaining = amountPaidNow;
    const stamp = new Date().toLocaleString();

    for (const log of unpaidLogs) {
      if (remaining <= 0) break;
      const currentPaid = getLogPaid(log);
      const currentBal = getLogBalance(log);
      const applied = Math.min(remaining, currentBal);
      const newPaidTotal = currentPaid + applied;
      const newBal = Number(log.total_amount) - newPaidTotal;
      const fullyCleared = newBal <= 0;
      const noteLine = `[${stamp}] Paid ${applied}/= (Total Paid: ${newPaidTotal}/=, Bal: ${Math.max(newBal, 0)}/=) by ${sellerUser}`;
      const nextNotes = log.audit_notes ? `${log.audit_notes}\n${noteLine}` : noteLine;

      const patchData = {
        amount_paid: newPaidTotal,
        is_paid: fullyCleared,
        audit_notes: nextNotes,
      };
      try {
        if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
        await axios.patch(`${API_URL}/logs/${log.id}/`, patchData, authHeaders);
      } catch (err) {
        if (!isNetworkErr(err)) throw err;
        enqueueSync({ method: "PATCH", url: `/logs/${log.id}/`, payload: patchData });
      }
      setLogs((prev) => {
        const next = prev.map((item) =>
          item.id === log.id
            ? { ...item, ...patchData, paid_at: fullyCleared ? new Date().toISOString() : item.paid_at }
            : item
        );
        localStorage.setItem("cm_logs", JSON.stringify(next));
        return next;
      });
      remaining -= applied;
    }

    if (navigator.onLine) await fetchAllData();
    const finalBalance = totalUnpaid - amountPaidNow;
    notify(
      finalBalance === 0
        ? `${staffName}'s balance cleared!`
        : `Recorded ${amountPaidNow}/= for ${staffName}. Remaining balance: ${finalBalance}/=`
    );
  };

  const reverseStaffPayment = async (staffName, totalPaid) => {
    if (isBusy || totalPaid <= 0) return;
    const input = window.prompt(
      `${staffName} currently has ${totalPaid}/= recorded as PAID.\nEnter mistaken amount to remove/reverse (e.g. 50):`,
      ""
    );
    if (input === null) return;
    const amountToRemove = Number(input);
    if (!Number.isFinite(amountToRemove) || amountToRemove <= 0 || amountToRemove > totalPaid) {
      return alert(`Please enter a valid amount between 1 and ${totalPaid}.`);
    }
    const reason = window.prompt("Reason for correction (optional):", "Mistaken payment entry") || "Payment adjustment";

    const paidLogs = logs
      .filter((l) => l.staff_name === staffName && getLogPaid(l) > 0)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

    let remaining = amountToRemove;
    const stamp = new Date().toLocaleString();

    for (const log of paidLogs) {
      if (remaining <= 0) break;
      const currentPaid = getLogPaid(log);
      const deducted = Math.min(remaining, currentPaid);
      const newPaidTotal = currentPaid - deducted;
      const newBal = Number(log.total_amount) - newPaidTotal;
      const noteLine = `[${stamp}] Reversed ${deducted}/= (New Paid: ${newPaidTotal}/=, Bal: ${newBal}/=) by ${sellerUser} - ${reason}`;
      const nextNotes = log.audit_notes ? `${log.audit_notes}\n${noteLine}` : noteLine;

      await axios.patch(
        `${API_URL}/logs/${log.id}/`,
        {
          amount_paid: newPaidTotal,
          is_paid: newPaidTotal >= Number(log.total_amount) && Number(log.total_amount) > 0,
          audit_notes: nextNotes,
        },
        authHeaders
      );
      remaining -= deducted;
    }

    await fetchAllData();
    notify(`Removed ${amountToRemove}/= from ${staffName}'s paid total for audit tally.`);
  };

  const reverseMealPayment = async (log) => {
    if (isBusy) return;
    const currentPaid = getLogPaid(log);
    if (currentPaid <= 0) return;
    const input = window.prompt(
      `${log.staff_name} (${log.food_name} on ${log.date}) has ${currentPaid}/= recorded as PAID.\nEnter mistaken amount to remove (e.g. 50):`,
      String(currentPaid)
    );
    if (input === null) return;
    const amountToRemove = Number(input);
    if (!Number.isFinite(amountToRemove) || amountToRemove <= 0 || amountToRemove > currentPaid) {
      return alert(`Please enter a valid amount between 1 and ${currentPaid}.`);
    }
    const reason = window.prompt("Reason for correction (optional):", "Mistaken payment entry") || "Payment adjustment";
    const newPaidTotal = currentPaid - amountToRemove;
    const newBal = Number(log.total_amount) - newPaidTotal;
    const stamp = new Date().toLocaleString();
    const noteLine = `[${stamp}] Removed ${amountToRemove}/= (New Paid: ${newPaidTotal}/=, Bal: ${newBal}/=) by ${sellerUser} - ${reason}`;
    const nextNotes = log.audit_notes ? `${log.audit_notes}\n${noteLine}` : noteLine;

    const patchData = {
      amount_paid: newPaidTotal,
      is_paid: newPaidTotal >= Number(log.total_amount) && Number(log.total_amount) > 0,
      audit_notes: nextNotes,
    };
    try {
      if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
      await axios.patch(`${API_URL}/logs/${log.id}/`, patchData, authHeaders);
      await fetchAllData();
    } catch (err) {
      if (!isNetworkErr(err)) throw err;
      const next = logs.map((item) => (item.id === log.id ? { ...item, ...patchData } : item));
      saveLocalCache(null, null, next);
      enqueueSync({ method: "PATCH", url: `/logs/${log.id}/`, payload: patchData });
    }
    notify(`Removed ${amountToRemove}/= from ${log.staff_name}'s meal record.`);
  };

  const removeStaffUnpaidDebt = async (staffName, totalUnpaid) => {
    if (isBusy || totalUnpaid <= 0) return;
    const input = window.prompt(
      `${staffName} currently has ${totalUnpaid}/= UNPAID balance.\nEnter mistaken unpaid amount to remove (1 to ${totalUnpaid}):`,
      String(totalUnpaid)
    );
    if (input === null) return;
    const cleaned = String(input).replace(/[^0-9.]/g, "");
    const amountToRemove = Number(cleaned);
    if (!Number.isFinite(amountToRemove) || amountToRemove <= 0 || amountToRemove > totalUnpaid) {
      return alert(`Please enter a valid amount between 1 and ${totalUnpaid}.`);
    }
    const reason = window.prompt("Reason for removing unpaid amount (optional):", "Mistaken meal/debt entry") || "Debt removed";

    const unpaidLogs = logs
      .filter((l) => l.staff_name === staffName && getLogBalance(l) > 0)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

    let remaining = amountToRemove;
    const stamp = new Date().toLocaleString();

    for (const log of unpaidLogs) {
      if (remaining <= 0) break;
      const currentPaid = getLogPaid(log);
      const currentBal = getLogBalance(log);
      const currentTotal = Number(log.total_amount);

      if (remaining >= currentBal && currentPaid === 0) {
        // Entire unpaid meal entry is removed
        setLogs((prev) => {
          const next = prev.filter((item) => item.id !== log.id);
          localStorage.setItem("cm_logs", JSON.stringify(next));
          return next;
        });
        try {
          if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
          await axios.delete(`${API_URL}/logs/${log.id}/`, authHeaders);
        } catch (err) {
          if (!isNetworkErr(err)) throw err;
          enqueueSync({ method: "DELETE", url: `/logs/${log.id}/` });
        }
        remaining -= currentBal;
      } else {
        // Partial debt reduction: reduce total_amount by reducing rate/quantity proportionally or adjusting rate
        const deductBal = Math.min(remaining, currentBal);
        const newTotal = Math.max(currentTotal - deductBal, currentPaid);
        const newQty = 1;
        const newRate = newTotal;
        const fullyCleared = newTotal <= currentPaid;
        const noteLine = `[${stamp}] Removed ${deductBal}/= unpaid debt (New Total: ${newTotal}/=, Paid: ${currentPaid}/=) by ${sellerUser} - ${reason}`;
        const nextNotes = log.audit_notes ? `${log.audit_notes}\n${noteLine}` : noteLine;
        const patchData = {
          quantity: newQty,
          rate: newRate,
          amount_paid: currentPaid,
          is_paid: fullyCleared,
          audit_notes: nextNotes,
        };
        try {
          if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
          await axios.patch(`${API_URL}/logs/${log.id}/`, patchData, authHeaders);
        } catch (err) {
          if (!isNetworkErr(err)) throw err;
          enqueueSync({ method: "PATCH", url: `/logs/${log.id}/`, payload: patchData });
        }
        setLogs((prev) => {
          const next = prev.map((item) =>
            item.id === log.id ? { ...item, ...patchData, total_amount: newTotal } : item
          );
          localStorage.setItem("cm_logs", JSON.stringify(next));
          return next;
        });
        remaining -= deductBal;
      }
    }

    if (navigator.onLine) await fetchAllData();
    notify(`Removed ${amountToRemove}/= from ${staffName}'s unpaid balance.`);
  };

  const deleteMealLog = async (id) => {
    if (isBusy || !window.confirm("Delete this meal entry?")) return;
    const updated = logs.filter((item) => item.id !== id);
    saveLocalCache(null, null, updated);
    if (editingMealId === id) resetMealForm();
    try {
      if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
      await axios.delete(`${API_URL}/logs/${id}/`, authHeaders);
      notify("Entry deleted");
    } catch (err) {
      if (!isNetworkErr(err)) throw err;
      enqueueSync({ method: "DELETE", url: `/logs/${id}/` });
      notify("Deleted offline — will sync when online.");
    }
  };

  const handleSaveStaff = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    const payload = { name: newStaffName.trim(), role: newStaffRole.trim() || "Staff" };
    try {
      if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
      if (editingStaffId) {
        await axios.patch(`${API_URL}/staff/${editingStaffId}/`, payload, authHeaders);
        notify("Staff updated");
      } else {
        await axios.post(`${API_URL}/staff/`, payload, authHeaders);
        notify("Staff added");
      }
      setEditingStaffId(null);
      setNewStaffName("");
      setNewStaffRole("Staff");
      fetchAllData();
    } catch (err) {
      if (!isNetworkErr(err)) throw err;
      if (editingStaffId) {
        saveLocalCache(staffList.map((s) => (s.id === editingStaffId ? { ...s, ...payload } : s)), null, null);
        enqueueSync({ method: "PATCH", url: `/staff/${editingStaffId}/`, payload });
      } else {
        const tempId = `temp_staff_${Date.now()}`;
        saveLocalCache([...staffList, { id: tempId, ...payload }], null, null);
        enqueueSync({ method: "POST", url: "/staff/", payload, tempId });
      }
      setEditingStaffId(null);
      setNewStaffName("");
      setNewStaffRole("Staff");
      notify("Staff saved offline — will sync when bundles return.");
    }
  };

  const startEditStaff = (s) => {
    setEditingStaffId(s.id);
    setNewStaffName(s.name);
    setNewStaffRole(s.role);
  };

  const deleteStaff = async (id) => {
    if (isBusy || !window.confirm("Remove this staff member?")) return;
    try {
      if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
      await axios.delete(`${API_URL}/staff/${id}/`, authHeaders);
      notify("Staff removed");
      fetchAllData();
    } catch (err) {
      if (!isNetworkErr(err)) throw err;
      saveLocalCache(staffList.filter((s) => s.id !== id), null, null);
      enqueueSync({ method: "DELETE", url: `/staff/${id}/` });
      notify("Staff removed offline — will sync later.");
    }
  };

  const handleSaveFood = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    const payload = { name: newFoodName.trim(), price: Number(newFoodPrice) };
    try {
      if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
      if (editingFoodId) {
        await axios.patch(`${API_URL}/menu/${editingFoodId}/`, payload, authHeaders);
        notify("Menu item updated");
      } else {
        await axios.post(`${API_URL}/menu/`, payload, authHeaders);
        notify("Menu item added");
      }
      setEditingFoodId(null);
      setNewFoodName("");
      setNewFoodPrice("");
      fetchAllData();
    } catch (err) {
      if (!isNetworkErr(err)) throw err;
      if (editingFoodId) {
        saveLocalCache(null, menuList.map((m) => (m.id === editingFoodId ? { ...m, ...payload } : m)), null);
        enqueueSync({ method: "PATCH", url: `/menu/${editingFoodId}/`, payload });
      } else {
        const tempId = `temp_food_${Date.now()}`;
        saveLocalCache(null, [...menuList, { id: tempId, ...payload }], null);
        enqueueSync({ method: "POST", url: "/menu/", payload, tempId });
      }
      setEditingFoodId(null);
      setNewFoodName("");
      setNewFoodPrice("");
      notify("Menu saved offline — will sync when bundles return.");
    }
  };

  const startEditFood = (m) => {
    setEditingFoodId(m.id);
    setNewFoodName(m.name);
    setNewFoodPrice(m.price);
  };

  const deleteFood = async (id) => {
    if (isBusy || !window.confirm("Remove this menu item?")) return;
    try {
      if (!navigator.onLine) throw Object.assign(new Error("Offline"), { offlineFallback: true });
      await axios.delete(`${API_URL}/menu/${id}/`, authHeaders);
      notify("Menu item removed");
      fetchAllData();
    } catch (err) {
      if (!isNetworkErr(err)) throw err;
      saveLocalCache(null, menuList.filter((m) => m.id !== id), null);
      enqueueSync({ method: "DELETE", url: `/menu/${id}/` });
      notify("Menu removed offline — will sync later.");
    }
  };

  const seedDefaultMenu = async () => {
    if (isBusy) return;
    for (const item of [{ name: "Mandazi", price: 10 }, { name: "Samosa", price: 20 }, { name: "Chapati", price: 20 }]) {
      try { await axios.post(`${API_URL}/menu/`, item, authHeaders); } catch (_) {}
    }
    notify("Default menu loaded");
    fetchAllData();
  };

  const exportToPDF = async () => {
    if (isBusy) return;
    setManualLoading(true);
    try {
      const doc = new jsPDF();
      let textStartX = 14;

      try {
        const img = new Image();
        img.src = "/login-logo.png";
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        canvas.getContext("2d").drawImage(img, 0, 0);
        const logoData = canvas.toDataURL("image/png");
        doc.addImage(logoData, "PNG", 14, 10, 18, 18);
        textStartX = 36;
      } catch (_) {}

      doc.setFontSize(14);
      doc.text(`ChakulaMenu Report (${selectedMonth})`, textStartX, 17);
      doc.setFontSize(10);
      doc.text(`Seller: ${sellerUser} | Cumulative: ${monthCumulativeTotal}/= (Paid: ${monthPaidTotal}/= | Unpaid: ${monthUnpaidTotal}/=)`, textStartX, 24);

      autoTable(doc, {
        startY: 34,
        head: [["Staff Name", "Items", "Paid", "Not Paid", "Staff Total"]],
        body: staffSummaryRows.map((r) => [r.name, r.qty, `${r.paid}/=`, `${r.unpaid}/=`, `${r.total}/=`]),
      });

      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 10,
        head: [["Date", "Staff", "Food", "Qty", "Total", "Paid", "Balance", "Status", "Audit Trail / Cashier"]],
        body: monthLogs.map((l) => [
          l.date,
          l.staff_name,
          l.food_name,
          l.quantity,
          `${l.total_amount}/=`,
          `${getLogPaid(l)}/=`,
          `${getLogBalance(l)}/=`,
          l.is_paid ? "CLEARED" : getLogPaid(l) > 0 ? "PARTIAL" : "UNPAID",
          [l.seller_name ? `By: ${l.seller_name}` : "", l.paid_at ? `Cleared: ${new Date(l.paid_at).toLocaleString()}` : "", l.audit_notes || ""].filter(Boolean).join(" | "),
        ]),
      });

      await savePdf(doc, `ChakulaMenu_${selectedMonth}.pdf`);
      notify("PDF downloaded!");
    } finally {
      setManualLoading(false);
    }
  };

  const renderStaffAuditRows = (rowsList) =>
    rowsList.map((row) => (
      <tr key={row.name}>
        <td><strong>{row.name}</strong></td>
        <td>{row.qty}</td>
        <td><strong>{row.total}/=</strong></td>
        <td style={{ color: "#15803d", fontWeight: 700 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
            <span>{row.paid}/=</span>
            {row.allTimePaid > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => reverseStaffPayment(row.name, row.allTimePaid)}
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
        <td style={{ color: row.priorUnpaid > 0 ? "#b45309" : "#64748b", fontWeight: 700 }}>{row.priorUnpaid}/=</td>
        <td style={{ color: row.allTimeUnpaid > 0 ? "#b91c1c" : "#15803d", fontWeight: 800 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
            <span>{row.allTimeUnpaid}/=</span>
            {row.allTimeUnpaid > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => removeStaffUnpaidDebt(row.name, row.allTimeUnpaid)}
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
                title="Remove mistaken unpaid balance"
              >
                - Remove
              </button>
            )}
          </div>
        </td>
        <td style={{ color: row.creditBalance > 0 ? "#0369a1" : "#64748b", fontWeight: 800 }}>
          {row.creditBalance > 0 ? `+${row.creditBalance}/= Credit` : "0/="}
        </td>
        <td>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "4px 10px",
              borderRadius: "6px",
              border: row.allTimeUnpaid === 0 ? "1.5px solid #15803d" : "1.5px solid #cbd5e1",
              background: row.allTimeUnpaid === 0 ? "#dcfce7" : "#f8fafc",
              color: row.allTimeUnpaid === 0 ? "#15803d" : "#0f172a",
              fontWeight: 700,
              fontSize: "0.82rem",
              cursor: row.allTimeUnpaid > 0 ? "pointer" : "default",
              margin: 0,
            }}
          >
            <input
              type="checkbox"
              checked={row.allTimeUnpaid === 0}
              disabled={isBusy || row.allTimeUnpaid === 0}
              onChange={() => recordStaffPayment(row.name, row.allTimeUnpaid)}
              style={{ width: "16px", height: "16px", accentColor: "#15803d", cursor: row.allTimeUnpaid > 0 ? "pointer" : "default" }}
            />
            <span>{row.allTimeUnpaid === 0 ? "Cleared" : `Pay (${row.allTimeUnpaid}/=)`}</span>
          </label>
        </td>
      </tr>
    ));

  return (
    <div className="portal-wrapper">
      {loadingBadge}
      <img src="/float1.png" alt="Left Decor" className="portal-float-img portal-float-left" />
      <img src="/float2.png" alt="Right Decor" className="portal-float-img portal-float-right" />
      {toast && <div className="toast-msg">{toast}</div>}

      <div className="container portal-content">
        <header>
          <div>
            <h1>ChakulaMenu</h1>
            <small>Seller: <strong>{sellerUser}</strong></small>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {syncQueue.length > 0 && (
              <button
                className="secondary"
                disabled={isBusy || !isOnline}
                style={{ background: isOnline ? "#15803d" : "#b45309" }}
                onClick={() => syncOfflineQueue(false)}
              >
                {isOnline ? `Sync (${syncQueue.length})` : `Offline (${syncQueue.length} queued)`}
              </button>
            )}
            <button className="secondary" disabled={isBusy} onClick={exportToPDF}>{isBusy ? "Loading..." : "Export PDF"}</button>
            <button className="secondary" disabled={isBusy} style={{ background: "#991b1b" }} onClick={handleLogout}>Logout</button>
          </div>
        </header>

        {(!isOnline || syncQueue.length > 0) && (
          <div
            style={{
              background: isOnline ? "#fef9c3" : "#fee2e2",
              color: isOnline ? "#854d0e" : "#991b1b",
              padding: "8px 12px",
              borderRadius: "8px",
              marginBottom: "10px",
              fontSize: "0.82rem",
              fontWeight: 700,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span>
              {isOnline
                ? `Online — ${syncQueue.length} offline record(s) ready to sync.`
                : `Offline Mode (No Data Bundles) — Working from phone storage (${syncQueue.length} pending sync).`}
            </span>
            {isOnline && syncQueue.length > 0 && (
              <button
                type="button"
                onClick={() => syncOfflineQueue(false)}
                style={{ padding: "3px 10px", fontSize: "0.78rem", background: "#15803d", color: "white", border: "none", borderRadius: "6px", cursor: "pointer" }}
              >
                Sync Now
              </button>
            )}
          </div>
        )}

        <div className="tabs">
          <button disabled={isBusy} className={tab === "log" ? "active" : ""} onClick={() => setTab("log")}>Record Meal</button>
          <button disabled={isBusy} className={tab === "summary" ? "active" : ""} onClick={() => setTab("summary")}>Totals ({activeStaffRows.length})</button>
          <button disabled={isBusy} className={tab === "cleared" ? "active" : ""} onClick={() => setTab("cleared")}>Cleared Sheets ({clearedLogs.length})</button>
          <button disabled={isBusy} className={tab === "staff" ? "active" : ""} onClick={() => setTab("staff")}>Staff ({staffList.length})</button>
          <button disabled={isBusy} className={tab === "menu" ? "active" : ""} onClick={() => setTab("menu")}>Menu ({menuList.length})</button>
          <button disabled={isBusy} className={tab === "reports" ? "active" : ""} onClick={() => setTab("reports")}>Reports</button>
          {isStaff && <button disabled={isBusy} className={tab === "admin" ? "active" : ""} onClick={() => setTab("admin")}>Approve Sellers</button>}
        </div>

        {isStaff && tab === "admin" && <AdminPanel apiUrl={API_URL} authHeaders={authHeaders} notify={notify} />}

        {tab === "reports" && <SalesReport
          logs={logs}
          staffList={staffList}
          menuList={menuList}
          sellerUser={sellerUser}
          isBusy={isBusy}
          onTogglePaid={togglePaidStatus}
          onReversePayment={reverseMealPayment}
          onEditMeal={(l) => { startEditMeal(l); setTab("log"); }}
          onDeleteMeal={deleteMealLog}
        />}

        {tab === "cleared" && (
          <div className="card" style={{ borderLeft: "4px solid #15803d" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "14px" }}>
              <div>
                <h3 style={{ margin: 0, color: "#15803d" }}>Cleared Sheets ({filteredClearedLogs.length})</h3>
                <small style={{ color: "#475569", fontWeight: 600 }}>Grouped by Clearance Date on top, with exact Time on the left of every row</small>
              </div>
              <input
                type="text"
                placeholder="Search cleared client or food..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ width: "210px", padding: "6px 10px", fontSize: "0.85rem" }}
              />
            </div>

            {clearedByDateGroups.length === 0 ? (
              <p style={{ color: "#64748b", fontWeight: 600 }}>No cleared records yet. Once a client or meal is cleared, it appears here grouped by date.</p>
            ) : (
              clearedByDateGroups.map((group) => (
                <div
                  key={group.dateKey}
                  style={{
                    marginBottom: "18px",
                    border: "1.5px solid #bbf7d0",
                    borderRadius: "10px",
                    overflow: "hidden",
                    background: "#ffffff",
                  }}
                >
                  <div
                    style={{
                      background: "#dcfce7",
                      color: "#14532d",
                      padding: "10px 14px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "8px",
                      borderBottom: "1.5px solid #bbf7d0",
                    }}
                  >
                    <strong style={{ fontSize: "0.98rem" }}>{group.dateLabel}</strong>
                    <span style={{ fontWeight: 800, fontSize: "0.86rem", background: "#15803d", color: "#ffffff", padding: "3px 10px", borderRadius: "999px" }}>
                      {group.items.length} Cleared | Total: {group.totalPaid.toLocaleString()}/=
                    </span>
                  </div>

                  <div style={{ overflowX: "auto" }}>
                    <table style={{ margin: 0 }}>
                      <thead>
                        <tr>
                          <th style={{ width: "95px" }}>Time</th>
                          <th>Staff Member</th>
                          <th>Food &amp; Qty</th>
                          <th>Meal Date</th>
                          <th>Paid</th>
                          <th>Method</th>
                          <th>Audit Details</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.items.map((l) => (
                          <tr key={l.id}>
                            <td style={{ fontWeight: 800, color: "#15803d", whiteSpace: "nowrap", background: "#f0fdf4" }}>
                              {l._timeLabel}
                            </td>
                            <td><strong>{l.staff_name}</strong></td>
                            <td>{l.quantity}x {l.food_name}</td>
                            <td>{l.date}</td>
                            <td style={{ color: "#15803d", fontWeight: 800 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                <span>{getLogPaid(l)}/=</span>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => reverseMealPayment(l)}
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
                              </div>
                            </td>
                            <td>{l.payment_method}</td>
                            <td style={{ fontSize: "0.75rem", whiteSpace: "pre-line", color: "#334155", minWidth: "170px" }}>
                              <div><strong>By:</strong> {l.seller_name || "Cashier"}</div>
                              {l.audit_notes && <div style={{ color: "#0f172a", marginTop: "2px" }}>{l.audit_notes}</div>}
                            </td>
                            <td style={{ whiteSpace: "nowrap" }}>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => togglePaidStatus(l)}
                                style={{ padding: "4px 8px", fontSize: "0.75rem", background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca", borderRadius: "6px", fontWeight: 700, cursor: "pointer" }}
                              >
                                Undo Clear
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "log" && (
          <>
            <form className="card" onSubmit={handleLogMeal}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h3>{editingMealId ? "Edit Meal Record" : "Record Staff Meal"}</h3>
                {editingMealId && <button type="button" className="secondary" disabled={isBusy} onClick={resetMealForm}>Cancel Edit</button>}
              </div>
              <div className="grid">
                <div><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
                <div>
                  <label>Staff Member</label>
                  <select value={selectedStaff} onChange={(e) => setSelectedStaff(e.target.value)} required>
                    {staffList.map((s) => {
                      const cr = allClearedMap[s.name]?.creditBalance || staffTotalsMap[s.name]?.creditBalance || 0;
                      return <option key={s.id} value={s.id}>{s.name}{cr > 0 ? ` (Credit: ${cr}/=)` : ""}</option>;
                    })}
                  </select>
                </div>
                <div><label>Food Item</label><select value={selectedFood} onChange={(e) => setSelectedFood(e.target.value)} required>{menuList.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.price}/=)</option>)}</select></div>
                <div><label>Quantity</label><input type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} required /></div>
                <div>
                  <label>Payment Method</label>
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                    <option value="CASH">Cash</option>
                    <option value="TILL">M-Pesa Till</option>
                    <option value="BONGA">Lipa na Bonga</option>
                    <option value="DEDUCTION">Salary Deduction</option>
                    <option value="FREE">Free Staff Meal</option>
                  </select>
                </div>
                <div><label>Paid Status</label><select value={isPaid ? "true" : "false"} onChange={(e) => setIsPaid(e.target.value === "true")}><option value="false">Not Paid</option><option value="true">Paid</option></select></div>
                <div><label>Total Amount</label><input type="text" value={`${totalAmount}/=`} readOnly /></div>
              </div>
              <button type="submit" className="primary" disabled={isBusy}>
                {isBusy ? "Loading..." : (editingMealId ? "Update Meal Record" : "Save Meal Record")}
              </button>
            </form>

          </>
        )}

        {tab === "summary" && (
          <>
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "14px" }}>
                <h3 style={{ margin: 0 }}>Staff Monthly Totals</h3>
                <div>
                  <label>Select Month</label>
                  <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} />
                </div>
              </div>

              <div className="grid" style={{ marginBottom: "16px" }}>
                <div style={{ background: "rgba(255,255,255,0.7)", padding: "12px", borderRadius: "8px" }}>
                  <small>Month Cumulative</small>
                  <div style={{ fontSize: "1.3rem", fontWeight: 800, color: "#14532d" }}>{monthCumulativeTotal}/=</div>
                </div>
                <div style={{ background: "rgba(255,255,255,0.7)", padding: "12px", borderRadius: "8px" }}>
                  <small>Total Paid</small>
                  <div style={{ fontSize: "1.3rem", fontWeight: 800, color: "#15803d" }}>{monthPaidTotal}/=</div>
                </div>
                <div style={{ background: "rgba(255,255,255,0.7)", padding: "12px", borderRadius: "8px" }}>
                  <small>Total Not Paid</small>
                  <div style={{ fontSize: "1.3rem", fontWeight: 800, color: "#b91c1c" }}>{monthUnpaidTotal}/=</div>
                </div>
              </div>

              {Object.values(allClearedMap).filter((r) => r.creditBalance > 0).length > 0 && (
                <div style={{ background: "#e0f2fe", border: "1.5px solid #7dd3fc", padding: "10px 12px", borderRadius: "8px", marginBottom: "14px" }}>
                  <div style={{ fontWeight: 800, color: "#0369a1", marginBottom: "4px", fontSize: "0.88rem" }}>
                    Staff with Overpaid / Advance Credit (Ready for Tomorrow):
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    {Object.values(allClearedMap)
                      .filter((r) => r.creditBalance > 0)
                      .map((r) => (
                        <span key={r.name} style={{ background: "white", color: "#0369a1", border: "1px solid #bae6fd", padding: "4px 10px", borderRadius: "999px", fontWeight: 700, fontSize: "0.82rem" }}>
                          {r.name}: +{r.creditBalance}/=
                        </span>
                      ))}
                  </div>
                </div>
              )}

              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead><tr><th>Staff Member</th><th>Month Items</th><th>Month Total</th><th>Month Paid</th><th>Prior Balance</th><th>Total Balance Due</th><th>Overpaid Credit</th><th>Cleared</th></tr></thead>
                  <tbody>
                    {activeStaffRows.length === 0 ? (
                      <tr><td colSpan="9">All staff balances are cleared for {selectedMonth}!</td></tr>
                    ) : (
                      renderStaffAuditRows(activeStaffRows)
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <h3>Cumulative Summary by Month</h3>
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead><tr><th>Month</th><th>Total Items</th><th>Total Paid</th><th>Total Not Paid</th><th>Monthly Cumulative</th></tr></thead>
                  <tbody>
                    {monthlyHistoryRows.map((m) => (
                      <tr key={m.month}>
                        <td><strong>{m.month}</strong></td>
                        <td>{m.items}</td>
                        <td style={{ color: "#15803d", fontWeight: 700 }}>{m.paid}/=</td>
                        <td style={{ color: "#b91c1c", fontWeight: 700 }}>{m.unpaid}/=</td>
                        <td><strong>{m.cumulative}/=</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === "staff" && (
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3>{editingStaffId ? "Edit Staff Member" : "Draft Staff Roster"}</h3>
              {editingStaffId && <button type="button" className="secondary" disabled={isBusy} onClick={() => { setEditingStaffId(null); setNewStaffName(""); setNewStaffRole("Staff"); }}>Cancel</button>}
            </div>
            <form onSubmit={handleSaveStaff} className="grid">
              <div><label>Staff Name</label><input type="text" placeholder="e.g. John Kamau" value={newStaffName} onChange={(e) => setNewStaffName(e.target.value)} required /></div>
              <div><label>Role</label><input type="text" value={newStaffRole} onChange={(e) => setNewStaffRole(e.target.value)} /></div>
              <div style={{ display: "flex", alignItems: "flex-end" }}>
                <button type="submit" className="primary" style={{ marginTop: 0 }} disabled={isBusy}>
                  {isBusy ? "Loading..." : (editingStaffId ? "Update Staff" : "+ Add Staff")}
                </button>
              </div>
            </form>
            <table style={{ marginTop: "14px" }}>
              <thead><tr><th>Name</th><th>Role</th><th>Edit / Delete</th></tr></thead>
              <tbody>
                {staffList.map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.name}</strong></td>
                    <td>{s.role}</td>
                    <td>
                      <button type="button" className="edit-btn" disabled={isBusy} onClick={() => startEditStaff(s)}>Edit</button>
                      <button type="button" className="del-btn" disabled={isBusy} onClick={() => deleteStaff(s.id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "menu" && (
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3>{editingFoodId ? "Edit Menu Item" : "Food Menu & Rates"}</h3>
              {editingFoodId ? (
                <button type="button" className="secondary" disabled={isBusy} onClick={() => { setEditingFoodId(null); setNewFoodName(""); setNewFoodPrice(""); }}>Cancel</button>
              ) : (
                menuList.length === 0 && <button className="secondary" disabled={isBusy} onClick={seedDefaultMenu}>{isBusy ? "Loading..." : "Load Mandazi / Samosa / Chapati"}</button>
              )}
            </div>
            <form onSubmit={handleSaveFood} className="grid">
              <div><label>Food Name</label><input type="text" value={newFoodName} onChange={(e) => setNewFoodName(e.target.value)} required /></div>
              <div><label>Price (KES)</label><input type="number" value={newFoodPrice} onChange={(e) => setNewFoodPrice(e.target.value)} required /></div>
              <div style={{ display: "flex", alignItems: "flex-end" }}>
                <button type="submit" className="primary" style={{ marginTop: 0 }} disabled={isBusy}>
                  {isBusy ? "Loading..." : (editingFoodId ? "Update Item" : "+ Add Item")}
                </button>
              </div>
            </form>
            <table style={{ marginTop: "14px" }}>
              <thead><tr><th>Food Item</th><th>Rate</th><th>Edit / Delete</th></tr></thead>
              <tbody>
                {menuList.map((m) => (
                  <tr key={m.id}>
                    <td><strong>{m.name}</strong></td>
                    <td>{m.price}/=</td>
                    <td>
                      <button type="button" className="edit-btn" disabled={isBusy} onClick={() => startEditFood(m)}>Edit</button>
                      <button type="button" className="del-btn" disabled={isBusy} onClick={() => deleteFood(m.id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
