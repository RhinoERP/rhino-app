import { AuthCard } from "@/components/auth/auth-card";
import { UpdatePasswordForm } from "@/components/auth/update-password-form";

export const metadata = { title: "Actualizar contraseña" };

export default function Page() {
  return (
    <AuthCard
      description="Por favor ingresa tu nueva contraseña a continuación"
      title="Restablecer tu Contraseña"
    >
      <UpdatePasswordForm />
    </AuthCard>
  );
}
