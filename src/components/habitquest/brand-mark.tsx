import Image from "next/image";

export function BrandMark({
  className,
  alt = "",
  priority = false,
}: {
  className?: string;
  alt?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src="/brand/habitquest-logo.png"
      alt={alt}
      width={80}
      height={80}
      priority={priority}
      className={className}
    />
  );
}
