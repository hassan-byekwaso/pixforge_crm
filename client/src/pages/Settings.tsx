import { useEffect, useState, type FormEvent } from 'react';
import { api, getErrorMessage } from '../services/api';

interface SettingsData {
  businessName: string; tagline: string; email: string; phone: string; internationalPhone: string;
  website: string; address: string; country: string; currency: string; timezone: string;
}

export function Settings() {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => { api.get<{ data: SettingsData }>('/settings').then((response) => setSettings(response.data.data)).catch((requestError) => setError(getErrorMessage(requestError))); }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setSaved(false);
    try { const response = await api.put<{ data: SettingsData }>('/settings', settings); setSettings(response.data.data); setSaved(true); }
    catch (requestError) { setError(getErrorMessage(requestError)); }
  };

  if (!settings) return error ? <div className="alert error">{error}</div> : <div className="loading-state">Loading settings...</div>;

  const update = (field: keyof SettingsData, value: string) => setSettings({ ...settings, [field]: value });

  return <>
    <div className="page-heading"><div><h1>Business settings</h1><p>Official identity and regional defaults</p></div></div>
    {error && <div className="alert error">{error}</div>}{saved && <div className="alert success">Business settings saved.</div>}
    <form className="panel settings-form" onSubmit={submit}>
      <div className="form-grid">
        <label>Business name<input value={settings.businessName} onChange={(event) => update('businessName', event.target.value)} required /></label>
        <label>Tagline<input value={settings.tagline} onChange={(event) => update('tagline', event.target.value)} required /></label>
        <label>Email<input type="email" value={settings.email} onChange={(event) => update('email', event.target.value)} required /></label>
        <label>Phone<input value={settings.phone} onChange={(event) => update('phone', event.target.value)} required /></label>
        <label>International phone<input value={settings.internationalPhone} onChange={(event) => update('internationalPhone', event.target.value)} required /></label>
        <label>Website<input type="url" value={settings.website} onChange={(event) => update('website', event.target.value)} required /></label>
        <label>Address<input value={settings.address} onChange={(event) => update('address', event.target.value)} /></label>
        <label>Country<input value={settings.country} onChange={(event) => update('country', event.target.value)} required /></label>
        <label>Currency<input value={settings.currency} onChange={(event) => update('currency', event.target.value.toUpperCase())} maxLength={3} required /></label>
        <label>Timezone<input value={settings.timezone} onChange={(event) => update('timezone', event.target.value)} required /></label>
        <div className="form-actions full-width"><button className="button primary" type="submit">Save settings</button></div>
      </div>
    </form>
  </>;
}
