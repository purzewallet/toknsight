import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";

/** Decorative icon (hidden from screen readers; always pair with text or an aria-label). */
export default function Icon({ icon, className }: { icon: IconDefinition; className?: string }) {
  return <FontAwesomeIcon icon={icon} className={className} fixedWidth aria-hidden="true" />;
}
