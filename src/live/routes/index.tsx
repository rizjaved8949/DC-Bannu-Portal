import { createFileRoute } from "@tanstack/react-router";
import { SecureWorkspace } from "../components";

export const Route = createFileRoute("/")({ component: SecureWorkspace });
