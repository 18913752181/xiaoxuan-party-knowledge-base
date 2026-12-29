import Image from "next/image";

export default function LoadingCat({ message }: { message: string }) {
  return (
    <div className="fixed inset-0 z-[200] grid place-items-center bg-white" data-loading-screen role="status" aria-label={message}>
      <Image
        src="/images/typing-cat.webp"
        alt=""
        width={320}
        height={142}
        unoptimized
        loading="eager"
        className="h-auto w-32 max-w-full motion-reduce:hidden"
      />
    </div>
  );
}
