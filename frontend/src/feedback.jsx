import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

const FeedbackContext = createContext(() => {});

export function useFeedback() {
  return useContext(FeedbackContext);
}

export function FeedbackProvider({ children }) {
  const [messages, setMessages] = useState([]);
  const timers = useRef(new Map());
  const sequence = useRef(0);
  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setMessages((current) => current.filter((message) => message.id !== id));
  }, []);
  const notify = useCallback((text, kind = "success") => {
    const id = ++sequence.current;
    setMessages((current) => [...current.slice(-2), { id, text, kind }]);
    timers.current.set(id, setTimeout(() => dismiss(id), kind === "error" ? 8000 : 5000));
  }, [dismiss]);
  useEffect(() => () => {
    timers.current.forEach(clearTimeout);
    timers.current.clear();
  }, []);
  return (
    <FeedbackContext.Provider value={notify}>
      {children}
      <div className="toast-stack" aria-label="Notifications">
        {messages.map(({ id, text, kind }) => {
          const Icon = kind === "error" ? AlertCircle : kind === "info" ? Info : CheckCircle2;
          return (
            <div key={id} className={"toast toast-" + kind} role={kind === "error" ? "alert" : "status"}>
              <Icon size={21} aria-hidden="true" />
              <span>{text}</span>
              <button type="button" aria-label="Dismiss notification" onClick={() => dismiss(id)}>
                <X size={17} />
              </button>
            </div>
          );
        })}
      </div>
    </FeedbackContext.Provider>
  );
}
