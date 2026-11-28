import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import {
  api,
  clearAuthSession,
  getStoredToken,
  getStoredUser,
  saveAuthSession,
} from "./api/client";
import Layout from "./components/Layout";
import Dashboard from "./pages/Dashboard";
import GapReport from "./pages/GapReport";
import Login from "./pages/Login";
import Quiz from "./pages/Quiz";
import RevisionPlan from "./pages/RevisionPlan";
import Upload from "./pages/Upload";

export default function App() {
  const [user, setUser] = useState(() => getStoredUser());
  const [token, setToken] = useState(() => getStoredToken());
  const [health, setHealth] = useState(null);

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth({ status: "offline" }));
  }, []);

  const handleLoginSuccess = (newToken, newUser) => {
    saveAuthSession(newToken, newUser);
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    clearAuthSession();
    setToken(null);
    setUser(null);
  };

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            token ? (
              <Navigate to="/" replace />
            ) : (
              <Login onLoginSuccess={handleLoginSuccess} />
            )
          }
        />
        <Route
          path="/"
          element={
            token ? (
              <Layout user={user} health={health} onLogout={handleLogout} />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        >
          <Route index element={<Dashboard health={health} />} />
          <Route path="upload" element={<Upload />} />
          <Route path="quiz" element={<Quiz />} />
          <Route path="gap-report" element={<GapReport />} />
          <Route path="revision-plan" element={<RevisionPlan />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
