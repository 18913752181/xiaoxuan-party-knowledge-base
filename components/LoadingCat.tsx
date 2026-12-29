import Image from "next/image";

export default function LoadingCat({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center gap-4 px-5 text-center" role="status">
      <Image
        src="/images/typing-cat.webp"
        alt=""
        width={320}
        height={142}
        unoptimized
        loading="eager"
        className="h-auto w-64 max-w-full motion-reduce:hidden"
      />
      <p className="text-sm text-neutral-500">{message}</p>
    </div>
  );
}
