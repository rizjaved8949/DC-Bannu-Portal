import { createFileRoute } from "@tanstack/react-router";
import { SecureLogin } from "../components";

export const Route = createFileRoute("/login")({ component: SecureLogin });
