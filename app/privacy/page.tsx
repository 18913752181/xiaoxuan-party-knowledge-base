import LegalDocumentPage from "@/app/legal/LegalDocumentPage";

export const metadata = {
  title: "隐私政策｜小宣资料库",
  description: "小宣资料库个人信息收集、使用、共享、保存与保护规则"
};

export default function PrivacyPage() {
  return (
    <LegalDocumentPage
      title="小宣资料库隐私政策"
      fileName="小宣资料库隐私政策.pdf"
      pdfPath="/legal/xiaoxuan-privacy-policy.pdf"
    />
  );
}
