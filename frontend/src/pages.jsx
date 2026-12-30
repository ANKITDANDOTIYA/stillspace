import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { CalendarDays, Clock, Video, Users, Plus, Check, ArrowRight } from "lucide-react";
import { api } from "./api";
import { useFeedback } from "./feedback";
import {
  Avatar,
  Back,
  Card,
  categories,
  date,
  Loading,
  Notice,
  SaveButton,
  photo,
  price,
  status,
  time,
  upcoming,
  useData,
} from "./shared";

function useAction() {
  const notify = useFeedback();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action, message) {
    setError("");
    setBusy(true);
    try {
      await action();
      if (message) notify(message);
    } catch (e) {
      setError(e.message);
      notify(e.message || "Something went wrong. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  }
  return { error, busy, run, notify };
}

export function Detail({ user, saved, toggle }) {
  const { id } = useParams();
  const { state } = useLocation();
  const from = state?.from || "/";
  const { data: item, error } = useData("sessions/" + id + "/");
  const action = useAction();
  const [confirmed, setConfirmed] = useState(false);
  const checkout = new URLSearchParams(location.search).get("checkout");
  const verification = useRef(false);
  useEffect(() => {
    if (user && item && checkout && !item.reserved && !verification.current) {
      verification.current = true;
      action.run(async () => {
        await api("payments/confirm/", "POST", { checkout, session: item.id });
        setConfirmed(true);
      }, "Payment verified. Your booking is confirmed.");
    }
  }, [user, item, checkout]);
  if (!item) return <Loading error={error} />;
  const booked = item.reserved || confirmed;
  const remaining = item.capacity - item.booked - Number(confirmed);
  return (
    <section className="wrap section">
      <Back to={from} state={{ returnToCard: id }}>
        {from === "/saved"
          ? "Saved sessions"
          : from === "/dashboard"
            ? "My bookings"
            : from === "/creator"
              ? "Creator dashboard"
              : "Explore sessions"}
      </Back>
      <div className="details">
        <div>
          <div className="detail-photo">
            <img className="feature" src={photo(item)} alt="" />
            {upcoming(item) && (
              <SaveButton item={item} saved={saved.includes(item.id)} toggle={toggle} />
            )}
          </div>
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
            <b className="status">{price(item.price_cents)}</b>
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
          {item.price_cents > 0 && <small>Stripe test checkout · No real money is charged.</small>}
          {location.search === "?cancelled=1" && !booked && (
            <p>Checkout cancelled. No booking was made.</p>
          )}
          <div className="booking-action">
            <Notice error={action.error} />
            {!booked && upcoming(item) && (
              <span className="booking-time">
                <b>{date(item)}</b>
                {time(item)} · {item.minutes} min
              </span>
            )}
            {booked ? (
              <>
                <p className="success" role="status">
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
                    const result = await api("bookings/", "POST", { session: item.id });
                    if (result.checkout) {
                      window.location.assign(result.checkout);
                      return;
                    }
                    setConfirmed(true);
                    action.notify("Booking confirmed. Find it in My bookings.");
                  })
                }
              >
                {action.busy ? "Processing…" : item.price_cents ? "Pay & book" : "Book now"}
              </button>
            ) : (
              <Link className="btn" to={"/signin?next=" + id}>
                Sign in to book
              </Link>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}

function Profile({ user, setUser, logout }) {
  const { data: features } = useData("features/");
  const action = useAction();
  return (
    <form
      className="panel narrow fields"
      onSubmit={(e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(e.currentTarget));
        if (!values.avatar) delete values.avatar;
        action.run(async () => {
          setUser(await api("me/", "PATCH", values));
        }, "Your profile has been saved.");
      }}
    >
      <div className="profile-preview">
        <Avatar user={user} />
        <div><b>{user.name}</b><small>{user.role === "creator" ? "Creator" : "User"}</small></div>
      </div>
      <label>
        Name
        <input name="name" defaultValue={user.name} required maxLength={80} />
      </label>
      {features?.uploads && (
        <label>
          Upload avatar (JPEG, PNG or WebP, up to 2 MB)
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={action.busy}
            onChange={(event) => {
              const file = event.target.files[0];
              if (!file) return;
              const data = new FormData();
              data.append("avatar", file);
              event.target.value = "";
              action.run(async () => {
                setUser(await api("me/avatar/", "POST", data));
              }, "Profile photo updated.");
            }}
          />
        </label>
      )}
      {user.avatar && (
        <button type="button" className="plain" disabled={action.busy} onClick={() => action.run(async () => {
          setUser(await api("me/", "PATCH", { avatar: "" }));
        }, "Profile photo removed.")}>Remove photo</button>
      )}
      <label>
        Avatar URL
        <input
          key={user.avatar}
          type="url"
          name="avatar"
          placeholder="https://…"
          defaultValue={user.avatar.startsWith("https://") ? user.avatar : ""}
          maxLength={500}
        />
      </label>
      <Notice error={action.error} />
      <button className="btn" disabled={action.busy}>
        {action.busy ? "Saving…" : "Save changes"}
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
          Active ({data.filter((b) => upcoming(b.session)).length})
        </button>
        <button aria-pressed={past} onClick={() => setPast(true)}>
          Past & cancelled ({data.filter((b) => !upcoming(b.session)).length})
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
      }, item.booked ? "Session cancelled. Attendees can see the update." : "Session deleted.");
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
              <Link to={"/sessions/" + item.id} state={{ from: "/creator" }}>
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
            <progress max={item.capacity} value={item.booked} aria-label="Booked places" />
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
            <p>Share your practice with an online session.</p>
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
                onClick={() => action.run(async () => setUser(await api("creator/", "POST")), "Creator access is ready. You can publish a session.")}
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

function SessionForm({ item, user }) {
  const { data: features } = useData("features/");
  const titleInput = useRef(null);
  const previewPanel = useRef(null);
  const action = useAction();
  const navigate = useNavigate();
  const [cover, setCover] = useState(item?.cover || 1);
  const [coverImage, setCoverImage] = useState(item?.cover_image || "");
  const [preview, setPreview] = useState(
    item || { title: "", category: "Yoga", minutes: 60, capacity: 12 },
  );
  function submit(e) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    action.run(async () => {
      const start = new Date(form.start);
      if (localDate(start) !== form.start) throw new Error("Choose a valid local time.");
      await api(item ? "sessions/" + item.id + "/" : "sessions/", item ? "PATCH" : "POST", {
        ...form,
        price_cents: item?.price_cents ?? Math.round(Number(form.price || 0) * 100),
        cover,
        cover_image: coverImage,
        start: start.toISOString(),
      });
      navigate("/creator");
    }, item ? "Session changes saved." : "Your session has been published.");
  }
  return (
    <div className="editor-layout">
      <form
        className="panel fields editor"
        onSubmit={submit}
        onChange={(e) => setPreview(Object.fromEntries(new FormData(e.currentTarget)))}
      >
        <div className="row">
          <h2>{item ? "Edit session" : "New session"}</h2>
          <button
            type="button"
            className="plain preview-link"
            onClick={() => previewPanel.current.focus()}
          >
            Preview
          </button>
        </div>
        <label>
          Title
          <input ref={titleInput} name="title" required maxLength={100} defaultValue={item?.title} />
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
                aria-pressed={!coverImage && cover === n}
                onClick={() => { setCover(n); setCoverImage(""); }}
              >
                <img src={photo({ cover: n })} alt="" />
              </button>
            ))}
          </div>
        </fieldset>
        {features?.uploads && (
          <label>
            Upload a cover from your device (up to 2 MB)
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={action.busy}
              onChange={(event) => {
                const file = event.target.files[0];
                if (!file) return;
                const data = new FormData();
                data.append("cover", file);
                event.target.value = "";
                action.run(async () => {
                  const result = await api("cover-images/", "POST", data);
                  setCoverImage(result.url);
                }, "Cover uploaded. Publish or save the session to use it.");
              }} />
            <small>JPEG, PNG or WebP. Select a preset above to replace your upload.</small>
          </label>
        )}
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
        {!item && features?.payments && (
          <label>
            Test price (USD)
            <input type="number" name="price" min="0" max="1000" step="0.01" defaultValue="0" required />
            <small>
              Use 0 for free or $0.50–$1,000 for Stripe test checkout. Price is fixed after publishing.
            </small>
          </label>
        )}
        <Notice error={action.error} />
        <button className="btn" disabled={action.busy}>
          {action.busy ? "Saving…" : item ? "Save changes" : "Publish session"}
        </button>
      </form>
      <aside className="preview" ref={previewPanel} tabIndex={-1}>
        <div className="row">
          <h3>Session preview</h3>
          <button
            type="button"
            className="plain preview-link"
            onClick={() => titleInput.current.focus()}
          >
            Edit
          </button>
        </div>
        <div className="card">
          <div className="cover">
            <img src={photo({ cover, cover_image: coverImage })} alt="" />
          </div>
          <div className="card-body">
            <div className="row">
              <span className="category">{preview.category}</span>
              <b className="status">
                {price(item?.price_cents ?? Math.round(Number(preview.price) * 100))}
              </b>
            </div>
            <h3>{preview.title || "Your session title"}</h3>
            <span className="host">with {user.name}</span>
            <div className="meta">
              <CalendarDays size={16} />
              {preview.start ? date(preview) + " · " + time(preview) : "Choose a start time"}
            </div>
            <p>
              <Clock size={16} />
              {preview.minutes || "—"} min <Users size={16} />
              {preview.capacity || "—"} places
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}

function Edit({ id, user }) {
  const { data, error } = useData("sessions/" + id + "/");
  if (!data) return <Loading error={error} />;
  if (data.creator.id !== user.id || !upcoming(data)) return <Navigate to="/creator" replace />;
  return <SessionForm item={data} user={user} />;
}

export function Editor({ user }) {
  const { id } = useParams();
  if (user.role !== "creator") return <Navigate to="/creator" replace />;
  return (
    <section className="wrap section">
      <Back to="/creator">Creator dashboard</Back>
      {id ? <Edit id={id} user={user} /> : <SessionForm user={user} />}
    </section>
  );
}
