import { Avatar } from '@/components/ui/avatar';
import { useSession } from '@/features/auth/session';
import { cn } from '@/lib/utils';
import { useMyAvatarUrl } from '../queries';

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
