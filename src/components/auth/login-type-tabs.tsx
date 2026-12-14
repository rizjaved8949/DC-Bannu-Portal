import { Building2, GraduationCap, HeartPulse, UsersRound } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type LoginType = "dc" | "male-office" | "female-office" | "school" | "hospital";

const TYPES = [
  {
    value: "dc",
    label: "Deputy Commissioner",
    title: "Deputy Commissioner sign-in",
    icon: Building2,
    description: "Use your district administration username and password.",
  },
  {
    value: "male-office",
    label: "Male Office",
    title: "Male office sign-in",
    icon: UsersRound,
    description: "Sign in to the institutions assigned to your male office.",
  },
  {
    value: "female-office",
    label: "Female Office",
    title: "Female office sign-in",
    icon: UsersRound,
    description: "Sign in to the institutions assigned to your female office.",
  },
  {
    value: "school",
    label: "School",
    title: "School sign-in",
    icon: GraduationCap,
    description: "Use the username and password issued to your school.",
  },
  {
    value: "hospital",
    label: "Hospital",
    title: "Hospital sign-in",
    icon: HeartPulse,
    description: "Use your hospital or health facility account.",
  },
] as const;

/** These are presentation categories, never role grants or authentication parameters. */
export function LoginTypeTabs({
  value,
  onChange,
}: {
  value: LoginType;
  onChange: (value: LoginType) => void;
}) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => {
        if (TYPES.some((type) => type.value === next)) onChange(next as LoginType);
      }}
      className="account-login-types"
    >
      <TabsList className="account-login-tablist" aria-label="Account type">
        {TYPES.map(({ value: type, label, icon: Icon }) => (
          <TabsTrigger key={type} value={type} data-kind={type} className="account-login-tab">
            <Icon className="size-4 shrink-0" aria-hidden />
            <span>{label}</span>
          </TabsTrigger>
        ))}
      </TabsList>
      {TYPES.map((type) => (
        <TabsContent key={type.value} value={type.value} className="account-login-description">
          <h2>{type.title}</h2>
          <p>{type.description}</p>
        </TabsContent>
      ))}
    </Tabs>
  );
}
