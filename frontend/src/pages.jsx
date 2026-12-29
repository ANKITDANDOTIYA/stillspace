import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { CalendarDays, Clock, Video, Users, Plus, Check, ArrowRight } from "lucide-react";
import { api } from "./api";
import {
  Avatar,
  Back,
  Card,
  categories,
  date,
  Loading,
  Notice,
  photo,
  status,
  time,
  upcoming,
  useData,
} from "./shared";

function useAction() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return { error, busy, run };
}

export function Detail({ user }) {
  const { id } = useParams();
  const { data: item, error } = useData("sessions/" + id + "/");
  const action = useAction();
  const [confirmed, setConfirmed] = useState(false);
  if (!item) return <Loading error={error} />;
  const booked = item.reserved || confirmed;
  const remaining = item.capacity - item.booked - Number(confirmed);
  return (
    <section className="wrap section">
      <Back />
      <div className="details">
        <div>
          <img className="feature" src={photo(item)} alt="" />
          <span className="category">{item.category}</span>
          <h2>{item.title}</h2>
          <div className="host">
            <Avatar user={item.creator} />
            Hosted by {item.creator.name}
          </div>
          <p className="description">{item.description}</p>
        </div>
        <aside className="panel">
          <div className="row">
            <h3>{status(item)} session</h3>
            <b className="status">Free</b>
          </div>
          <p>
            <CalendarDays size={19} />
            {date(item)}, {new Date(item.start).getFullYear()}
          </p>
          <p>
            <Clock size={19} />
            {time(item)} · {item.minutes} min
          </p>
          <p>
            <Video size={19} />
            Online
          </p>
          <p>
            <Users size={19} />
            {remaining} of {item.capacity} spots open
          </p>
          <small>Times shown in your local time zone</small>
          <Notice error={action.error} />
          {booked ? (
            <>
              <p className="success">
                <Check size={20} />
                {item.cancelled ? "Session cancelled" : "Booking confirmed"}
              </p>
              <Link to="/dashboard" className="btn">
                My bookings
              </Link>
            </>
          ) : !upcoming(item) ? (
            <p>This session is {status(item).toLowerCase()}.</p>
          ) : user?.id === item.creator.id ? (
            <Link className="btn" to="/creator">
              Manage session
            </Link>
          ) : !remaining ? (
            <button className="btn" disabled>
              Session full
            </button>
          ) : user ? (
            <button
              className="btn"
              disabled={action.busy}
              onClick={() =>
                action.run(async () => {
                  await api("bookings/", "POST", { session: item.id });
                  setConfirmed(true);
                })
              }
            >
              {action.busy ? "Booking…" : "Book now"}
            </button>
          ) : (
            <Link className="btn" to={"/signin?next=" + id}>
              Sign in to book
            </Link>
          )}
        </aside>
      </div>
    </section>
  );
}

function Profile({ user, setUser, logout }) {
  const action = useAction();
  const [success, setSuccess] = useState(false);
  return (
    <form
      className="panel narrow fields"
      onChange={() => setSuccess(false)}
      onSubmit={(e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(e.currentTarget));
        action.run(async () => {
          setUser(await api("me/", "PATCH", values));
          setSuccess(true);
        });
      }}
    >
      <div className="host">
        <Avatar user={user} />
        <b>{user.role === "creator" ? "Creator" : "User"}</b>
      </div>
      <label>
        Name
        <input name="name" defaultValue={user.name} required maxLength={80} />
      </label>
      <label>
        Avatar URL
        <input
          type="url"
          name="avatar"
          placeholder="https://…"
          defaultValue={user.avatar}
          maxLength={500}
        />
      </label>
      <Notice error={action.error} />
      {success && <span role="status">Profile saved.</span>}
      <button className="btn" disabled={action.busy}>
        Save changes
      </button>
      <button type="button" className="plain" onClick={logout}>
        Sign out
      </button>
    </form>
  );
}

function Bookings() {
  const { data, error } = useData("bookings/");
  const [past, setPast] = useState(false);
  if (!data) return <Loading error={error} />;
  const items = data.filter((b) => upcoming(b.session) !== past);
  if (past) items.reverse();
  return (
    <>
      <div className="filters">
        <button aria-pressed={!past} onClick={() => setPast(false)}>
          Active
        </button>
        <button aria-pressed={past} onClick={() => setPast(true)}>
          Past & cancelled
        </button>
      </div>
      {items.length ? (
        <div className="grid">
          {items.map((b) => (
            <Card key={b.id} item={b.session} booking />
          ))}
        </div>
      ) : (
        <div className="empty">
          <p>{past ? "No past or cancelled bookings." : "You have no upcoming bookings."}</p>
          <Link to="/" className="btn">
            Explore sessions
          </Link>
        </div>
      )}
    </>
  );
}

export function Dashboard({ profile, user, setUser, logout }) {
  return (
    <section className="wrap section">
      <div className="row">
        <h2>{profile ? "My profile" : "My bookings"}</h2>
        {user && (
          <Link className="back" to={profile ? "/dashboard" : "/profile"}>
            {profile ? "My bookings" : "Edit profile"}
            <ArrowRight size={16} />
          </Link>
        )}
      </div>
      {!user ? (
        <div className="panel booking-intro">
          <CalendarDays size={34} aria-hidden="true" />
          <h3>See your upcoming sessions</h3>
          <p>Sign in to check your next session and review past or cancelled bookings.</p>
          <div className="actions">
            <Link className="btn" to="/signin?next=dashboard">
              Sign in to view bookings
            </Link>
            <Link className="btn secondary" to="/">
              Explore sessions
            </Link>
          </div>
        </div>
      ) : profile ? (
        <Profile user={user} setUser={setUser} logout={logout} />
      ) : (
        <Bookings />
      )}
    </section>
  );
}

function Manage() {
  const [revision, setRevision] = useState(0);
  const { data, error } = useData("creator/dashboard/?v=" + revision);
  const action = useAction();
  if (!data) return <Loading error={error} />;
  function remove(item) {
    const prompt = item.booked
      ? "Cancel this session? Attendees will see it as cancelled."
      : "Delete this session permanently?";
    if (window.confirm(prompt))
      action.run(async () => {
        await api("sessions/" + item.id + "/", "DELETE");
        setRevision(revision + 1);
      });
  }
  return (
    <>
      <div className="row">
        <h2>Creator dashboard</h2>
        <Link className="btn" to="/creator/new">
          <Plus size={18} />
          New session
        </Link>
      </div>
      <p>
        {data.sessions.length} sessions · {data.bookings.length} bookings
      </p>
      <Notice error={action.error} />
      {!data.sessions.length && (
        <div className="empty">Create your first session to start taking bookings.</div>
      )}
      {data.sessions.map((item) => (
        <article className="panel manage" key={item.id}>
          <div className="row">
            <img src={photo(item)} alt="" />
            <div className="summary">
              <span className="category">{status(item)}</span>
              <Link to={"/sessions/" + item.id}>
                <h3>{item.title}</h3>
              </Link>
              <span>
                {date(item)} · {time(item)} · {item.minutes} min
              </span>
            </div>
            {upcoming(item) && (
              <div className="actions">
                <Link className="btn secondary" to={"/creator/" + item.id + "/edit"}>
                  Edit
                </Link>
                <button className="plain danger" disabled={action.busy} onClick={() => remove(item)}>
                  {item.booked ? "Cancel" : "Delete"}
                </button>
              </div>
            )}
          </div>
          <details>
            <summary>
              {item.booked} of {item.capacity} booked
            </summary>
            {data.bookings
              .filter((b) => b.session === item.id)
              .map((b, i) => (
                <p className="row" key={i}>
                  <b>{b.name}</b>
                  <span>Booked {new Date(b.created).toLocaleDateString()}</span>
                </p>
              ))}
            {!item.booked && <p>No bookings yet.</p>}
          </details>
        </article>
      ))}
    </>
  );
}

export function Creator({ user, setUser }) {
  const action = useAction();
  return (
    <section className="wrap section">
      {user?.role === "creator" ? (
        <Manage />
      ) : (
        <div className="panel host-intro">
          <div>
            <h2>Host a session</h2>
            <p>Share your practice with a free online session.</p>
            <ul>
              <li>
                <CalendarDays size={20} />
                Choose a date and duration.
              </li>
              <li>
                <Users size={20} />
                Set the number of places available.
              </li>
              <li>
                <Video size={20} />
                Publish your session and see who books.
              </li>
            </ul>
            <Notice error={action.error} />
            {user ? (
              <button
                className="btn"
                disabled={action.busy}
                onClick={() => action.run(async () => setUser(await api("creator/", "POST")))}
              >
                Become a creator
              </button>
            ) : (
              <Link className="btn" to="/signin?next=creator">
                Sign in to host
              </Link>
            )}
          </div>
          <img src="/6.webp" alt="" />
        </div>
      )}
    </section>
  );
}

function localDate(value) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function SessionForm({ item }) {
  const action = useAction();
  const navigate = useNavigate();
  const [cover, setCover] = useState(item?.cover || 1);
  function submit(e) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    action.run(async () => {
      const start = new Date(form.start);
      if (localDate(start) !== form.start) throw new Error("Choose a valid local time.");
      await api(item ? "sessions/" + item.id + "/" : "sessions/", item ? "PATCH" : "POST", {
        ...form,
        cover,
        start: start.toISOString(),
      });
      navigate("/creator");
    });
  }
  return (
    <form className="panel fields editor" onSubmit={submit}>
      <h2>{item ? "Edit session" : "New session"}</h2>
      <label>
        Title
        <input name="title" required maxLength={100} defaultValue={item?.title} />
      </label>
      <label>
        Category
        <select name="category" defaultValue={item?.category}>
          {Object.keys(categories).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>Cover image</legend>
        <div className="covers">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button
              type="button"
              key={n}
              aria-label={"Cover " + n}
              aria-pressed={cover === n}
              onClick={() => setCover(n)}
            >
              <img src={photo({ cover: n })} alt="" />
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        Description
        <textarea
          name="description"
          required
          rows={4}
          maxLength={2000}
          defaultValue={item?.description}
        />
      </label>
      <label>
        Start time ({Intl.DateTimeFormat().resolvedOptions().timeZone})
        <input
          name="start"
          type="datetime-local"
          min={localDate(Date.now() + 60000)}
          required
          defaultValue={item && localDate(item.start)}
        />
      </label>
      <div className="pair">
        <label>
          Duration (min)
          <input
            name="minutes"
            type="number"
            min="10"
            max="480"
            required
            defaultValue={item?.minutes || 60}
          />
        </label>
        <label>
          Capacity
          <input
            name="capacity"
            type="number"
            min={item?.booked || 1}
            max="500"
            required
            defaultValue={item?.capacity || 12}
          />
        </label>
      </div>
      <Notice error={action.error} />
      <button className="btn" disabled={action.busy}>
        {item ? "Save changes" : "Publish session"}
      </button>
    </form>
  );
}

function Edit({ id, user }) {
  const { data, error } = useData("sessions/" + id + "/");
  if (!data) return <Loading error={error} />;
  if (data.creator.id !== user.id || !upcoming(data)) return <Navigate to="/creator" replace />;
  return <SessionForm item={data} />;
}

export function Editor({ user }) {
  const { id } = useParams();
  if (user.role !== "creator") return <Navigate to="/creator" replace />;
  return (
    <section className="wrap section">
      <Back to="/creator">Creator dashboard</Back>
      {id ? <Edit id={id} user={user} /> : <SessionForm />}
    </section>
  );
}
