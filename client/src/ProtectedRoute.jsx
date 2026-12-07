import { Navigate, useLocation } from 'react-router';
import { useAuth } from './AuthContext.jsx';

// Visitors without a session go to the login page; "from" remembers where they wanted to go.
// This protects the SCREENS; the API still protects the data.
export default function ProtectedRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return children;
}