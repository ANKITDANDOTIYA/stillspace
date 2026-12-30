import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown } from "lucide-react";

export const dateOptions = ["Any date", "Today", "Tomorrow", "Next 7 days", "Next 30 days"];

export default function DatePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef(null);
  const trigger = useRef(null);
  const list = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    function outside(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  function show() {
    setActive(Math.max(0, dateOptions.indexOf(value)));
    setOpen(true);
  }
  function choose(index) {
    onChange(dateOptions[index]);
    setOpen(false);
    trigger.current?.focus();
  }
  function keys(event) {
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + dateOptions.length) % dateOptions.length);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setActive(event.key === "Home" ? 0 : dateOptions.length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(active);
    }
  }
  return (
    <div className="date-picker" ref={root} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button type="button" ref={trigger} className="date-trigger" aria-haspopup="listbox"
        aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => open ? setOpen(false) : show()}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            show();
          }
        }}>
        <CalendarDays size={19} aria-hidden="true" />
        <span>{value}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div id={id} ref={list} className="date-menu" role="listbox" tabIndex={-1}
          aria-label="Session date" aria-activedescendant={id + "-" + active} onKeyDown={keys}>
          {dateOptions.map((option, index) => (
            <div key={option} id={id + "-" + index} role="option" aria-selected={value === option}
              className={active === index ? "date-option active" : "date-option"}
              onMouseEnter={() => setActive(index)} onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}>
              {option}{value === option && <Check size={16} aria-hidden="true" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
