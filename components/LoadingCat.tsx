export default function LoadingCat({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center gap-4 px-5 text-center" role="status">
      <video
        className="w-64 max-w-full rounded-2xl motion-reduce:hidden"
        src="/images/download-cat.mp4"
        poster="/images/download-cat.webp"
        autoPlay muted playsInline loop aria-hidden="true"
      />
      <p className="text-sm text-neutral-500">{message}</p>
    </div>
  );
}
