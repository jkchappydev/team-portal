import type { ReactNode } from "react";
import { Center, Paper } from "@mantine/core";
import { useGlassScope } from "../motion/useGlassScope";

// 로그인·승인 대기·내 정보 입력 등 포털에 들어오기 전 화면 공통 카드 (바탕·카드·버튼은 포털과 같은 글래스 재질)
export function AuthCard({ maw = 400, children }: { maw?: number; children: ReactNode }) {
  useGlassScope();
  return (
    <Center mih="100vh" p="md">
      <Paper withBorder p={32} w="100%" maw={maw} className="glass-panel">
        {children}
      </Paper>
    </Center>
  );
}
