import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  NavLink,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  Github,
  Eye,
  EyeOff,
  LogIn,
  Compass,
  CalendarCheck,
  PlusCircle,
  LogOut,
  X,
  Heart,
  ArrowRight,
  Search,
  ChevronDown,
  SlidersHorizontal,
  LayoutGrid,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "@fontsource/dm-serif-display/latin-400.css";
import "@fontsource/dm-serif-display/latin-400-italic.css";
import { api } from "./api";
import { Avatar, Card, categories, Loading, Notice, Back, startDate, useData } from "./shared";
import { Detail, Dashboard, Creator, Editor } from "./pages";
import DatePicker, { dateOptions } from "./DatePicker";
import { FeedbackProvider, useFeedback } from "./feedback";
import "./style.css";

function rememberProvider(provider) {
  try {
    sessionStorage.setItem("stillspace-oauth", provider);
  } catch {
    // Sign-in can continue when browser storage is unavailable.
  }
}

function takeProvider() {
  try {
    const provider = sessionStorage.getItem("stillspace-oauth");
    sessionStorage.removeItem("stillspace-oauth");
    return provider;
  } catch {
    return null;
  }
}

function Header({ user, logout, savedCount }) {
  const creator = user?.role === "creator";
  const saved = (
    <NavLink className="icon saved-link" to="/saved" aria-label="Saved sessions">
      <Heart size={21} />
      {savedCount > 0 && <span className="saved-count">{savedCount}</span>}
      <span className="mobile-label">Saved</span>
    </NavLink>
  );
  return (
    <header>
      <div className="wrap header">
        <Link className="logo" to="/">
          <span className="lotus" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          Stillspace
        </Link>
        <nav aria-label="Main navigation">
          <NavLink to="/">
            <Compass size={21} />
            Explore
          </NavLink>
          <NavLink to="/dashboard">
            <CalendarCheck size={21} />
            <span className="desktop-label">My bookings</span>
            <span className="mobile-label">Bookings</span>
          </NavLink>
          {saved}
          <NavLink to="/creator">
            <PlusCircle size={21} />
            <span className="desktop-label">{creator ? "Creator dashboard" : "Host a session"}</span>
            <span className="mobile-label">{creator ? "Creator" : "Host"}</span>
          </NavLink>
        </nav>
        <div className="actions">
          {saved}
          {user ? (
            <>
              <Link aria-label="Profile" to="/profile">
                <Avatar user={user} />
              </Link>
              <button className="icon" aria-label="Sign out" title="Sign out" onClick={logout}>
                <LogOut size={19} />
              </button>
            </>
          ) : (
            <Link className="btn login" to="/signin">
              <LogIn size={17} />
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function Catalog({ saved, toggle, favorites }) {
  const notify = useFeedback();
  const { data, error } = useData("sessions/");
  const { state } = useLocation();
  useEffect(() => {
    if (data && state?.returnToCard) {
      document.getElementById("session-" + state.returnToCard)?.scrollIntoView({ block: "center" });
    }
  }, [data, state]);
  const [params, setParams] = useSearchParams();
  const query = params.get("q") || "";
  const category = params.get("category") || "All sessions";
  const range = dateOptions.includes(params.get("date")) ? params.get("date") : "Any date";
  const sort = params.get("sort") || "Soonest";
  const available = params.has("available");
  const [showFilters, setShowFilters] = useState(available || params.has("duration"));
  const duration = params.get("duration") || "Any duration";
  const filtersActive =
    query || category !== "All sessions" || range !== "Any date" || available || params.has("duration");
  function filter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = { Today: 1, Tomorrow: 2, "Next 7 days": 7, "Next 30 days": 30 };
  const end = new Date(today);
  end.setDate(end.getDate() + days[range]);
  const results = data?.filter((item) => {
    if (favorites && !saved.includes(item.id)) return false;
    if (available && item.booked >= item.capacity) return false;
    if (duration === "Up to 30 min" && item.minutes > 30) return false;
    if (duration === "31–60 min" && (item.minutes <= 30 || item.minutes > 60)) return false;
    if (duration === "Over 60 min" && item.minutes <= 60) return false;
    if (category !== "All sessions" && category !== item.category) return false;
    if (
      range !== "Any date" &&
      (startDate(item) >= end ||
        (range === "Tomorrow" && startDate(item).toDateString() === today.toDateString()))
    )
      return false;
    return [item.title, item.creator.name, item.category]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  });
  if (sort === "Shortest") results?.sort((a, b) => a.minutes - b.minutes);
  if (sort === "Longest") results?.sort((a, b) => b.minutes - a.minutes);
  if (sort === "Most available")
    results?.sort((a, b) => b.capacity - b.booked - (a.capacity - a.booked));
  function reset() {
    setParams({}, { replace: true });
  }
  return (
    <>
      {!favorites && (
        <section className="hero">
          <div className="wrap">
            <h1>
              Find your <em>calm.</em>
            </h1>
            <p>Explore live sessions in yoga, meditation, and mindful living.</p>
            <form
              className="search"
              onSubmit={(e) => {
                e.preventDefault();
                document.getElementById("catalog").scrollIntoView();
                if (results) notify(`Showing ${results.length} matching ${results.length === 1 ? "session" : "sessions"}.`, "info");
              }}
            >
              <Search size={21} />
              <input
                type="search"
                placeholder="Search sessions or hosts"
                aria-label="Search sessions or hosts"
                value={query}
                onChange={(e) => filter("q", e.target.value)}
              />
              <DatePicker value={range} onChange={(date) => filter("date", date === "Any date" ? "" : date)} />
              <button className="btn">Search</button>
            </form>
          </div>
        </section>
      )}
      <section className="wrap section" id="catalog">
        {favorites && <Back />}
        <div className="row">
          <h2>{favorites ? "Saved sessions" : "Explore sessions"}</h2>
          {!favorites && (
            <div className="catalog-controls">
              <button
                className="filter-switch"
                aria-expanded={showFilters}
                aria-controls="more-filters"
                onClick={() => setShowFilters(!showFilters)}
              >
                <SlidersHorizontal size={17} />
                Filters
              </button>
              <label className="select sort">
                {sort}
                <ChevronDown size={15} />
                <select
                  aria-label="Sort sessions"
                  value={sort}
                  onChange={(e) => filter("sort", e.target.value === "Soonest" ? "" : e.target.value)}
                >
                  {["Soonest", "Shortest", "Longest", "Most available"].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
        {!favorites && (
          <>
            <div className="filters categories">
              {Object.entries({ "All sessions": LayoutGrid, ...categories }).map(([label, Icon]) => (
                <button
                  key={label}
                  aria-pressed={category === label}
                  onClick={() => filter("category", label === "All sessions" ? "" : label)}
                >
                  <Icon size={17} />
                  {label}
                </button>
              ))}
            </div>
            <div id="more-filters" className="extra-filters" hidden={!showFilters}>
              <label>
                Duration
                <select
                  value={duration}
                  onChange={(e) =>
                    filter("duration", e.target.value === "Any duration" ? "" : e.target.value)
                  }
                >
                  {["Any duration", "Up to 30 min", "31–60 min", "Over 60 min"].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label className="available">
                <input
                  type="checkbox"
                  checked={available}
                  onChange={(e) => filter("available", e.target.checked ? "1" : "")}
                />
                Available spots only
              </label>
            </div>
            {results && (filtersActive || sort !== "Soonest") && (
              <div className="filter-summary">
                <span role="status">
                  {results.length} {results.length === 1 ? "session" : "sessions"}
                  {range !== "Any date" && " · " + range}
                  {params.has("duration") && " · " + duration}
                  {available && " · Available"}
                </span>
                <button className="plain" onClick={reset}>
                  <X size={15} />
                  Clear filters
                </button>
              </div>
            )}
          </>
        )}
        {!results ? (
          <Loading error={error} />
        ) : results.length ? (
          <div className="grid">
            {results.map((item) => (
              <Card key={item.id} item={item} saved={saved.includes(item.id)} toggle={toggle} />
            ))}
          </div>
        ) : (
          <div className="empty">
            {favorites ? (
              <>
                <p>Tap the heart on a session to save it on this device.</p>
                <Link to="/" className="btn">
                  Explore sessions
                </Link>
              </>
            ) : (
              <>
                <p>{filtersActive ? "No sessions match your filters." : "No upcoming sessions yet."}</p>
              </>
            )}
          </div>
        )}
      </section>
    </>
  );
}

function SignIn({ user, setUser }) {
  const notify = useFeedback();
  const [params] = useSearchParams();
  const next = params.get("next") || "";
  const destination = /^\d+$/.test(next)
    ? "/sessions/" + next
    : next === "creator"
      ? "/creator"
      : "/dashboard";
  const provider = params.get("provider") === "google" ? "Google" : "GitHub";
  const [register, setRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const errors = {
    setup: provider + " sign-in needs OAuth credentials. You can use email in the meantime.",
    auth: provider + " sign-in failed or was cancelled. Try again.",
    expired: "Your sign-in expired. Please sign in again.",
  };
  async function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      await api("auth/email/" + (register ? "register/" : "login/"), "POST", data);
      const profile = await api("me/");
      setUser(profile);
      notify(register ? "Your account is ready. Welcome to Stillspace!" : "You’re signed in.");
    } catch (err) {
      setError(err.message);
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  }
  if (user) return <Navigate to={destination} replace />;
  return (
    <section className="wrap section auth">
      <Back />
      <form className="panel narrow fields" onSubmit={submit}>
        <div className="center">
          <h2>{register ? "Create your account" : "Welcome to Stillspace"}</h2>
          <p>
            {register
              ? "Join Stillspace to book and host sessions."
              : next === "creator"
                ? "Sign in to host a session."
                : next === "dashboard"
                  ? "Sign in to see your bookings."
                  : "Sign in to book a session or host your own."}
          </p>
        </div>
        <Notice error={error || errors[params.get("error")]} />
        {register && (
          <label>
            Name
            <input name="name" autoComplete="name" required maxLength={80} />
          </label>
        )}
        <label>
          Email
          <input
            type="email"
            name="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            maxLength={254}
          />
        </label>
        <div className="password">
          <label>
            Password
            <input
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete={register ? "new-password" : "current-password"}
              placeholder={register ? "At least 8 characters" : "Enter your password"}
              required
              minLength={register ? 8 : 1}
              maxLength={128}
            />
          </label>
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword(!showPassword)}
          >
            {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        </div>
        <button className="btn" disabled={busy || user === undefined}>
          {busy ? "Please wait…" : register ? "Create account" : "Sign in with email"}
        </button>
        <div className="divider">or continue with</div>
        <div className="pair">
          <a className="btn secondary" href={"/api/auth/google/?next=" + encodeURIComponent(next)}
            onClick={() => rememberProvider("google")}>
            <b className="google-mark" aria-hidden="true">
              G
            </b>
            Google
          </a>
          <a className="btn secondary" href={"/api/auth/github/?next=" + encodeURIComponent(next)}
            onClick={() => rememberProvider("github")}>
            <Github size={20} />
            GitHub
          </a>
        </div>
        <div className="center">
          {register ? "Already have an account? " : "New to Stillspace? "}
          <button
            className="plain"
            type="button"
            disabled={busy}
            onClick={() => {
              setRegister(!register);
              setError("");
              setShowPassword(false);
            }}
          >
            {register ? "Sign in" : "Create account"}
          </button>
        </div>
      </form>
    </section>
  );
}

function App() {
  const notify = useFeedback();
  const [user, setUser] = useState(undefined);
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("saved"));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    setProblem("");
  }, [pathname]);
  useEffect(() => {
    api("me/")
      .then((profile) => {
        setUser(profile ?? null);
        const provider = takeProvider();
        if (provider) {
          if (profile) notify(`Signed in with ${provider === "google" ? "Google" : "GitHub"}.`);
        }
      })
      .catch((e) => setProblem(e.message));
  }, []);
  function toggle(id) {
    const wasSaved = saved.includes(id);
    const next = wasSaved ? saved.filter((n) => n !== id) : [...saved, id];
    setSaved(next);
    try {
      localStorage.setItem("saved", JSON.stringify(next));
      notify(wasSaved ? "Removed from saved sessions." : "Session added to your saved list.");
    } catch {
      setProblem("This browser blocked local storage. Saved sessions will reset on refresh.");
      notify("Saved sessions could not be stored on this device.", "error");
    }
  }
  async function logout() {
    try {
      await api("auth/logout/", "POST");
      setUser(null);
      navigate("/");
      notify("You’ve signed out.");
    } catch (e) {
      setProblem(e.message);
      notify(e.message, "error");
    }
  }
  function guard(page, guest) {
    if (user === undefined) return <Loading error={problem} />;
    return user ? page : (guest ?? <Navigate to="/signin" replace />);
  }
  return (
    <>
      <Header user={user} logout={logout} savedCount={saved.length} />
      <main>
        <Notice error={problem} />
        <Routes>
          <Route path="/" element={<Catalog key="home" saved={saved} toggle={toggle} />} />
          <Route
            path="/saved"
            element={<Catalog key="saved" favorites saved={saved} toggle={toggle} />}
          />
          <Route path="/signin" element={<SignIn user={user} setUser={setUser} />} />
          <Route
            path="/sessions/:id"
            element={<Detail key={pathname} user={user} saved={saved} toggle={toggle} />}
          />
          <Route
            path="/dashboard"
            element={guard(<Dashboard user={user} logout={logout} />, <Dashboard />)}
          />
          <Route
            path="/profile"
            element={guard(<Dashboard profile user={user} setUser={setUser} logout={logout} />)}
          />
          <Route
            path="/creator"
            element={guard(<Creator user={user} setUser={setUser} />, <Creator />)}
          />
          <Route path="/creator/new" element={guard(<Editor user={user} />)} />
          <Route path="/creator/:id/edit" element={guard(<Editor key={pathname} user={user} />)} />
          <Route
            path="*"
            element={
              <div className="empty">
                <h2>Page not found</h2>
                <Back />
              </div>
            }
          />
        </Routes>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <FeedbackProvider><App /></FeedbackProvider>
  </BrowserRouter>,
);
