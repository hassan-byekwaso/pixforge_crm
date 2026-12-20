import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setSubmitting(true);
    try { await login(email, password); navigate('/'); }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Login failed'); }
    finally { setSubmitting(false); }
  };

  return <main className="login-page">
    <section className="login-panel">
      <div className="login-brand"><span className="brand-mark">P</span><div><strong>PixForge Technologies</strong><small>AI CRM</small></div></div>
      <div className="login-heading"><div className="lock-icon"><LockKeyhole size={20} /></div><h1>Administrator sign in</h1><p>Access your internal business workspace.</p></div>
      <form onSubmit={submit}>
        {error && <div className="alert error">{error}</div>}
        <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required /></label>
        <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></label>
        <button className="button primary" type="submit" disabled={submitting}>{submitting ? 'Signing in...' : 'Sign in'}</button>
      </form>
    </section>
  </main>;
}
