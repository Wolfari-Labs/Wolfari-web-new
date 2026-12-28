import { Avatar } from '@/components/ui/avatar';
import { useSession } from '@/features/auth/session';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { tripKeys } from '@/features/trips/queries';
import type { Membership } from '@/features/trips/trips-repository';
import { useAvatarUrl, useMyAvatarUrl } from '../queries';

interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/** The viewer's session reflects edits immediately, even before the member list refreshes. */
export function MemberAvatar({ member, ...props }: AvatarProps & { member?: Membership }) {
  const { profile } = useSession();
  if (!profile || !member || member.left_at) return <Avatar {...props} />;
  if (member.user_id === profile.id)
    return <MyAvatar size={props.size ?? 'md'} className={props.className} />;
  if (!member.avatar_version) return <Avatar {...props} />;
  return <TripAvatar member={member} viewer={profile.id} {...props} />;
}

function TripAvatar({
  member,
  viewer,
  ...props
}: AvatarProps & { member: Membership; viewer: string }) {
  const { trips } = useRepositories();
  const image = useQuery({
    queryKey: [
      ...tripKeys.detail(member.trip_id),
      'member-avatar',
      viewer,
      member.id,
      member.avatar_version,
    ],
    queryFn: ({ signal }) => trips.memberAvatar(member.trip_id, member.id, signal),
    staleTime: 60_000,
    gcTime: 0,
    retry: false,
  });
  const url = useAvatarUrl(image.isError ? null : image.data);
  return <Avatar {...props} src={url} />;
}

/** The signed-in person's avatar: their uploaded photo, else their initials. */
export function MyAvatar({
  size = 'sm',
  className,
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const { profile } = useSession();
  const url = useMyAvatarUrl();
  return (
    <Avatar name={profile?.full_name || '?'} src={url} size={size} className={cn(className)} />
  );
}
