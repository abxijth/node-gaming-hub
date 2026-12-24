import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, Lock } from 'lucide-react';
import { Brand } from '@/components/Brand';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { getErrorMessage } from '@/lib/utils';

export function AdminLoginPage() {
  const { session, profile, loading, signIn, signOut } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && session && profile?.is_active) {
      navigate('/admin', { replace: true });
    }
  }, [loading, session, profile, navigate]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email, password);
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const blockedSession = !loading && session && profile && !profile.is_active;

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Card>
          <CardHeader>
            <Brand className="w-fit" />
            <h1 className="pt-2 text-4xl font-bold">Staff sign in</h1>
            <CardDescription>Use your staff account to manage the lounge.</CardDescription>
          </CardHeader>
          <CardContent>
          {blockedSession ? (
            <div className="mt-6 space-y-4">
              <Alert variant="destructive"><AlertDescription>Your staff account is deactivated. Contact the owner to restore access.</AlertDescription></Alert>
              <Button type="button" variant="outline" onClick={() => void signOut()} className="w-full">
                Sign out
              </Button>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Label htmlFor="admin-email">Email</Label>
                <Input
                  id="admin-email"
                  type="email"
                  autoComplete="username"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="admin-password">Password</Label>
                <Input
                  id="admin-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              {error && (
                <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
              )}
              <Button type="submit" size="lg" className="w-full" disabled={submitting || loading}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                {submitting ? 'Signing in…' : 'Sign in'}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Forgot your password? Ask the owner to reset it from Staff management.
              </p>
            </form>
          )}
          </CardContent>
        </Card>
        <Button asChild variant="link" className="mt-3 px-0"><Link to="/"><ArrowLeft aria-hidden="true" /> Back to website</Link></Button>
      </div>
    </main>
  );
}
