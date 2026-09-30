import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { TENANT_ID } from "@/lib/tenant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export default function Auth() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (isSignUp) {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          // Der Tenant reist im Signup-Metadatum mit: der DB-Trigger macht den
          // ersten Signup je Tenant zum Admin. Ohne tenant_id landete der
          // Account in der ersten Instanz.
          data: { tenant_id: TENANT_ID },
          // Ohne emailRedirectTo nutzt Supabase die im Projekt hinterlegte
          // Site-URL (Instanz 1) — die Bestätigungsmail soll aber auf die
          // Instanz zeigen, auf der registriert wurde.
          emailRedirectTo: window.location.origin,
        },
      });
      setLoading(false);
      if (error) {
        toast.error(error.message);
      } else {
        toast.success("Account erstellt! Du wirst weitergeleitet...");
        navigate("/admin");
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setLoading(false);
      if (error) {
        toast.error(error.message);
      } else {
        navigate("/admin");
      }
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-6">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <h1 className="font-mono-label text-muted-foreground mb-2">
            {isSignUp ? "ADMIN REGISTRIERUNG" : "ADMIN LOGIN"}
          </h1>
        </div>
        <Input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="bg-card border-border text-foreground"
        />
        <Input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={6}
          className="bg-card border-border text-foreground"
        />
        <Button type="submit" disabled={loading} className="w-full">
          {loading ? "..." : isSignUp ? "Registrieren" : "Login"}
        </Button>
        <button
          type="button"
          onClick={() => setIsSignUp(!isSignUp)}
          className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          {isSignUp ? "Bereits registriert? Login" : "Noch kein Account? Registrieren"}
        </button>
      </form>
    </div>
  );
}
