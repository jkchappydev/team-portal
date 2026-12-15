import { Anchor } from "@mantine/core";
import { copyText } from "../documents/clipboard";
import { showToast } from "../toast/toastStore";

export function ContactEmailButton({ email, truncate }: { email: string; truncate?: boolean }) {
  const copyEmail = () => {
    copyText(email)
      .then(() => showToast("이메일 주소를 복사했습니다"))
      .catch(() => showToast("이메일 주소를 복사하지 못했습니다"));
  };

  return (
    <Anchor component="button" type="button" size="sm" className="contact-email-copy" aria-label={`${email} 복사`}
      truncate={truncate} title={truncate ? email : undefined} onClick={copyEmail}>
      {email}
    </Anchor>
  );
}
