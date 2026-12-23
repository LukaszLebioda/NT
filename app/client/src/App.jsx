import { useEffect, useState } from "react";
import NovelCreatePage from "./NovelCreatePage.jsx";

export default function App() {
  const [path, setPath] = useState(window.location.pathname);
  const [status, setStatus] = useState("checking...");

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    fetch("/health")
      .then((res) => res.json())
      .then((data) => setStatus(data.status))
      .catch(() => setStatus("unreachable"));
  }, []);

  if (path === "/novels/new") {
    return (
      <main>
        <NovelCreatePage />
      </main>
    );
  }

  return (
    <main>
      <h1>NovelTracker</h1>
      <p>API status: {status}</p>
      <a href="/novels/new">Add a novel</a>
    </main>
  );
}
