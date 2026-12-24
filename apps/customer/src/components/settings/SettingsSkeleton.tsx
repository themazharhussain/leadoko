import Skeleton from '@leadoko/ui/components/ui/Skeleton';
import SettingsSection from './SettingsSection';

type SettingsSkeletonProps = {
  /** Heights of the blocks inside the panel, top to bottom, as Tailwind classes. */
  blocks: readonly string[];
};

/** A settings panel while its content loads: the same panel, with grey blocks where the content will be. */
export default function SettingsSkeleton({ blocks }: SettingsSkeletonProps) {
  return (
    <SettingsSection>
      {blocks.map((block, index) => (
        <Skeleton key={index} className={block} />
      ))}
    </SettingsSection>
  );
}
