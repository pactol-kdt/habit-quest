import { FriendsPanel } from "~/components/habitquest/friends-panel";
import { PageHeader } from "~/components/habitquest/page-header";

export default function FriendsRoute() {
  return (
    <div className="grid gap-4 pt-4 md:gap-6 md:pt-2">
      <PageHeader
        eyebrow="Social"
        title="Your circle"
        support="Friends, requests, and recent activity. An account keeps this private to you."
      />
      <FriendsPanel />
    </div>
  );
}
