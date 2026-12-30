import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Clock, Video, ArrowLeft, Heart, Flower2, Wind, Waves, Leaf, Sun } from "lucide-react";
import { api } from "./api";

export const categories = {
  Yoga: Sun,
  Meditation: Flower2,
  "Sound healing": Waves,
  Breathwork: Wind,
  Mindfulness: Leaf,
};
export const photo = (item) => item.cover_image || "/" + item.cover + ".webp";
export const price = (cents) => (cents ? "$" + (cents / 100).toFixed(2) + " · Test" : "Free");
export const startDate = (item) => new Date(item.start);
export const time = (item) =>
  startDate(item).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
export const date = (item) =>
  startDate(item).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
export const upcoming = (item) => !item.cancelled && startDate(item) > new Date();
export const status = (item) => (item.cancelled ? "Cancelled" : upcoming(item) ? "Upcoming" : "Past");
export function useData(path) {
  const [state, setState] = useState({});
  useEffect(() => {
    let active = true;
    api(path)
      .then((data) => {
        if (active) setState({ data });
      })
      .catch((error) => {
        if (active) setState({ error: error.message });
      });
    return () => {
      active = false;
    };
  }, [path]);
  return state;
}
export function Notice({ error }) {
  return error ? <p role="alert">{error}</p> : null;
}
export function Loading({ error }) {
  return (
    <div className="empty">
      {error ? (
        <>
          <Notice error={error} />
          <button onClick={() => location.reload()}>Try again</button>
        </>
      ) : (
        "Loading…"
      )}
    </div>
  );
}
export function Back({ to = "/", children = "Explore sessions", state }) {
  return (
    <Link className="back" to={to} state={state}>
      <ArrowLeft size={17} />
      {children}
    </Link>
  );
}
export function Avatar({ user }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [user.avatar]);
  return user.avatar && !failed ? (
    <img
      className="avatar"
      src={user.avatar}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  ) : (
    <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
  );
}
export function SaveButton({ item, saved, toggle }) {
  return (
    <button
      className="heart"
      aria-label={saved ? "Remove from saved" : "Save session"}
      title={saved ? "Remove from saved" : "Save session"}
      aria-pressed={saved}
      onClick={() => toggle(item.id)}
    >
      <Heart size={19} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}
export function Card({ item, saved, toggle, booking }) {
  const { pathname, search } = useLocation();
  const remaining = item.capacity - item.booked;
  return (
    <article className="card" id={"session-" + item.id}>
      <Link to={"/sessions/" + item.id} state={{ from: pathname + search }}>
        <div className="cover">
          <img src={photo(item)} alt="" loading="lazy" />
          <div className="date">
            <b>{startDate(item).getDate()}</b>
            {startDate(item).toLocaleDateString("en-US", { month: "short" })}
          </div>
        </div>
        <div className="card-body">
          <div className="row">
            <span className="category">{item.category}</span>
            <b className="status">
              {booking
                ? status(item)
                : remaining <= 0
                  ? "Full"
                  : remaining <= 3
                    ? remaining + (remaining === 1 ? " spot left" : " spots left")
                    : price(item.price_cents)}
            </b>
          </div>
          <h3>{item.title}</h3>
          <span className="host">with {item.creator.name}</span>
          <div className="meta">
            <Clock size={16} />
            {time(item)} · {item.minutes} min{" "}
            <span>
              <Video size={17} />
              Online
            </span>
          </div>
        </div>
      </Link>
      {toggle && <SaveButton item={item} saved={saved} toggle={toggle} />}
    </article>
  );
}
