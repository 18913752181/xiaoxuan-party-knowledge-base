import LegalDocumentPage from "@/app/legal/LegalDocumentPage";

export const metadata = {
  title: "用户服务协议｜小宣资料库",
  description: "小宣资料库账号、资料、会员订单及服务使用规则"
};

export default function TermsPage() {
  return (
    <LegalDocumentPage
      title="小宣资料库用户服务协议"
      fileName="小宣资料库用户服务协议.pdf"
      pdfPath="/legal/xiaoxuan-user-service-agreement.pdf"
    />
  );
}
