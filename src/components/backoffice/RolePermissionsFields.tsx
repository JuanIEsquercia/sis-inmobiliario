"use client";

import { useRef, useState } from "react";
import { PermissionTree } from "@/components/backoffice/PermissionTree";
import { ROLE_DEFAULT_PERMISSIONS } from "@/lib/permissions";
import type { StaffRole } from "@/generated/prisma/client";

interface RolePermissionsFieldsProps {
  defaultRole: StaffRole;
  defaultPermissions: string[];
}

export function RolePermissionsFields({ defaultRole, defaultPermissions }: RolePermissionsFieldsProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  // Un ADMIN recibe SIEMPRE el catálogo completo de permisos (ver
  // conPermisosEfectivos en lib/auth.ts): lo que se tilde abajo no le
  // cambia nada. Antes el árbol se mostraba igual y se podía "sacarle"
  // un permiso a un admin, que lo seguía teniendo (pasó el 22/12: una
  // usuaria con rol Admin seguía viendo todos los contratos).
  const [role, setRole] = useState<StaffRole>(defaultRole);

  function applyRoleDefaults(role: StaffRole) {
    const defaults = ROLE_DEFAULT_PERMISSIONS[role];
    const form = wrapperRef.current?.closest("form");
    if (!form) return;
    form.querySelectorAll<HTMLInputElement>('input[name="permissions"]').forEach((input) => {
      input.checked = defaults.includes(input.value);
    });
    // Los checkboxes de módulo escuchan "change" en el form para
    // recalcular su estado (todo/algo/nada tildado) — dispararlo a mano
    // porque los toggles de arriba fueron programáticos, no clicks.
    form.dispatchEvent(new Event("change", { bubbles: true }));
  }

  return (
    <div ref={wrapperRef} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="role" className="text-sm font-medium text-foreground">
          Rol
        </label>
        <select
          id="role"
          name="role"
          defaultValue={defaultRole}
          onChange={(e) => {
            setRole(e.target.value as StaffRole);
            applyRoleDefaults(e.target.value as StaffRole);
          }}
          className="field w-fit"
        >
          <option value="AGENTE">Agente</option>
          <option value="ADMIN">Admin</option>
        </select>
        <p className="text-xs text-muted">Cambiar el rol precarga sus permisos por defecto — se pueden ajustar abajo.</p>
      </div>

      {role === "ADMIN" && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm leading-relaxed text-foreground/80">
          <strong>Un Admin tiene todos los permisos, siempre:</strong> ve y administra todos los contratos y toda la Caja,
          aunque no esté en ningún grupo. Los permisos no se pueden recortar. Para limitar lo que ve o hace, cambiá el rol a{" "}
          <strong>Agente</strong> y elegí sus permisos.
        </p>
      )}

      {/* Oculto (no quitado) para un Admin: así, si se vuelve a Agente,
          los tildes siguen ahí. */}
      <div className={role === "ADMIN" ? "hidden" : undefined}>
        <p className="mb-2 text-sm font-medium text-foreground">Permisos</p>
        <PermissionTree defaultChecked={defaultPermissions} />
      </div>
    </div>
  );
}
