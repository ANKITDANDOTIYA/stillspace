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
  LogIn,
  Menu,
  X,
  Heart,
  ArrowRight,
  CalendarDays,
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
import "./style.css";

function Header({ user, logout }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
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
        <nav className={open ? "open" : ""}>
          <NavLink to="/">Explore</NavLink>
          <NavLink to="/dashboard">My bookings</NavLink>
          <NavLink to="/creator">
            {user?.role === "creator" ? "Creator dashboard" : "Host a session"}
          </NavLink>
          {user && (
            <button className="plain" onClick={logout}>
              Sign out
            </button>
          )}
        </nav>
        <div className="actions">
          <NavLink className="icon" to="/saved" aria-label="Saved sessions">
            <Heart size={21} />
          </NavLink>
          {user ? (
            <Link aria-label="Profile" to="/profile">
              <Avatar user={user} />
            </Link>
          ) : (
            <Link className="btn login" to="/signin">
              <LogIn size={17} />
              Sign in
            </Link>
          )}
          <button
            className="icon menu"
            aria-expanded={open}
            aria-label="Menu"
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}

function Catalog({ saved, toggle, favorites }) {
  const { data, error } = useData("sessions/");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All sessions");
  const [range, setRange] = useState("Any date");
  const [sort, setSort] = useState("Soonest");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = { Today: 1, Tomorrow: 2, "Next 7 days": 7, "Next 30 days": 30 };
  const end = new Date(today);
  end.setDate(end.getDate() + days[range]);
  const results = data?.filter((item) => {
    if (favorites && !saved.includes(item.id)) return false;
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
    setQuery("");
    setCategory("All sessions");
    setRange("Any date");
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
              }}
            >
              <Search size={21} />
              <input
                type="search"
                placeholder="Search sessions or hosts"
                aria-label="Search sessions or hosts"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <label className="select">
                <CalendarDays size={18} />
                <span>{range}</span>
                <ChevronDown size={15} />
                <select aria-label="Date" value={range} onChange={(e) => setRange(e.target.value)}>
                  {["Any date", ...Object.keys(days)].map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </label>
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
            <label className="select sort">
              <SlidersHorizontal size={17} />
              {sort}
              <ChevronDown size={15} />
              <select aria-label="Sort sessions" value={sort} onChange={(e) => setSort(e.target.value)}>
                {["Soonest", "Shortest", "Longest", "Most available"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {!favorites && (
          <div className="filters">
            {Object.entries({ "All sessions": LayoutGrid, ...categories }).map(([label, Icon]) => (
              <button key={label} aria-pressed={category === label} onClick={() => setCategory(label)}>
                <Icon size={17} />
                {label}
              </button>
            ))}
          </div>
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
                <p>No sessions match your filters.</p>
                <button className="btn" onClick={reset}>
                  Clear filters
                </button>
              </>
            )}
          </div>
        )}
      </section>
    </>
  );
}

function SignIn({ user }) {
  const [params] = useSearchParams();
  const next = params.get("next") || "";
  const errors = {
    setup: "GitHub sign-in needs a client ID and secret. See the README for setup.",
    auth: "GitHub sign-in failed or was cancelled. Try again.",
    expired: "Your sign-in expired. Please sign in again.",
  };
  if (user) return <Navigate to="/dashboard" replace />;
  return (
    <section className="wrap section">
      <Back />
      <div className="panel narrow center">
        <h2>Welcome to Stillspace</h2>
        <p>Sign in to book a session or host your own.</p>
        <Notice error={errors[params.get("error")]} />
        <a className="btn" href={"/api/auth/github/?next=" + encodeURIComponent(next)}>
          <Github size={20} />
          Continue with GitHub
        </a>
      </div>
    </section>
  );
}

function App() {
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
      .then((profile) => setUser(profile ?? null))
      .catch((e) => setProblem(e.message));
  }, []);
  function toggle(id) {
    const next = saved.includes(id) ? saved.filter((n) => n !== id) : [...saved, id];
    setSaved(next);
    try {
      localStorage.setItem("saved", JSON.stringify(next));
    } catch {
      setProblem("This browser blocked local storage. Saved sessions will reset on refresh.");
    }
  }
  async function logout() {
    try {
      await api("auth/logout/", "POST");
      setUser(null);
      navigate("/");
    } catch (e) {
      setProblem(e.message);
    }
  }
  function guard(page) {
    if (user === undefined) return <Loading error={problem} />;
    return user ? page : <Navigate to="/signin" replace />;
  }
  return (
    <>
      <Header user={user} logout={logout} />
      <main>
        <Notice error={problem} />
        <Routes>
          <Route path="/" element={<Catalog key="home" saved={saved} toggle={toggle} />} />
          <Route
            path="/saved"
            element={<Catalog key="saved" favorites saved={saved} toggle={toggle} />}
          />
          <Route path="/signin" element={<SignIn user={user} />} />
          <Route path="/sessions/:id" element={<Detail key={pathname} user={user} />} />
          <Route path="/dashboard" element={guard(<Dashboard user={user} logout={logout} />)} />
          <Route
            path="/profile"
            element={guard(<Dashboard profile user={user} setUser={setUser} logout={logout} />)}
          />
          <Route path="/creator" element={guard(<Creator user={user} setUser={setUser} />)} />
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
    <App />
  </BrowserRouter>,
);
