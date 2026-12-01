import 'package:cloud_firestore/cloud_firestore.dart';
import '../config/operator_info.dart';

/// Versioned consent text. Operator identity/contact and Firebase processing
/// arrangements must be completed and reviewed before a public launch.
class SignupConsent {
  const SignupConsent(
      {this.termsAccepted = false, this.privacyAccepted = false});
  static const version = '2026-10-08-v1';
  final bool termsAccepted;
  final bool privacyAccepted;
  bool get isAccepted => termsAccepted && privacyAccepted;
  Map<String, dynamic> toMap() => {
        'termsAccepted': termsAccepted,
        'privacyAccepted': privacyAccepted,
        'consentVersion': version,
        'consentedAt': FieldValue.serverTimestamp(),
      };

  static const terms = '''ONEPOINT 이용약관

1. 서비스
ONEPOINT는 스포츠 코치 탐색, 레슨 신청·매칭, 채팅, 활동 기록과 영상 공유를 제공합니다. 코치 신청은 관리자 심사를 거치며 회원가입 완료와 코치 승인 여부는 별도로 관리됩니다.

2. 회원가입과 계정
회원은 필수 동의, 가입 유형 선택 및 필수 정보를 입력하여 가입을 완료합니다. 이메일 또는 Google 인증만으로 가입이 완료되지는 않습니다. 본인의 정보를 정확히 입력하고 계정을 안전하게 관리해야 합니다.

3. 이용자의 책임
다른 사람을 사칭하거나 개인정보를 무단으로 게시해서는 안 됩니다. 불법 콘텐츠, 괴롭힘, 허위 경력, 저작권·초상권 침해, 서비스 방해 행위는 금지됩니다. 사진·영상은 게시할 권한이 있는 자료만 등록합니다.

4. 레슨과 코치
레슨 일정과 진행 조건은 당사자가 확인하여 합의합니다. 코치 승인 표시는 플랫폼의 등록 심사를 의미하며 모든 레슨의 품질이나 결과를 보장하지 않습니다. 결제·환불 조건은 결제 기능 도입 시 별도로 안내합니다.

5. 운영과 이용 제한
운영자는 신고 내용과 사실관계를 확인하여 부적절한 콘텐츠 및 계정 이용을 제한할 수 있습니다. 긴급한 보안·안전 조치를 제외하고 사유를 안내하고 이의 제기 기회를 제공합니다. 점검 등으로 서비스가 일시 중단될 수 있습니다.

6. 권리와 약관 변경
회원이 작성한 콘텐츠의 권리는 작성자에게 있습니다. 운영자는 서비스 제공에 필요한 범위에서 이를 표시합니다. 회원은 서비스 이용 중단과 개인정보 관련 권리 행사를 요청할 수 있습니다. 중요한 약관 변경은 적용 전 안내하며 필요한 경우 다시 동의를 받습니다.

7. 분쟁
이 약관은 대한민국 법령에 따라 해석하며 분쟁은 관련 법령에 따라 해결합니다. 법령이 정한 이용자의 권리를 제한하지 않습니다.

운영자 및 고객지원
${OperatorInfo.name} · ${OperatorInfo.email} · ${OperatorInfo.phone}
이용약관: ${OperatorInfo.website}/terms.html
''';

  static const privacy = '''개인정보 수집·이용 동의

수집·이용 목적
회원 식별과 로그인, 가입 및 프로필 관리, 레슨 신청·매칭·채팅, 코치 신청 심사와 승인, 서비스 운영 및 부정 이용 대응에 이용합니다.

필수 항목
계정 식별자(UID), 이메일, 이름 또는 닉네임, 선택한 가입 유형, 동의 여부·문서 버전·동의 시각을 처리합니다. 이메일 가입 시 비밀번호는 Firebase Authentication에서 인증을 위해 처리하며 회원 프로필이나 관리자 화면에는 저장·표시하지 않습니다. Google 가입 시 인증 제공자의 계정 정보를 이용합니다.
코치 신청 시 코치 이름, 주요 종목, 경력 및 시그니처 기술을 추가로 처리합니다.

선택 항목과 서비스 이용 기록
프로필 사진, 목표 티어, 소개, 소개·연습 영상은 입력하지 않아도 가입할 수 있습니다. 직접 입력하거나 등록한 정보는 프로필 표시 목적으로 처리됩니다. 레슨 신청·진행 기록, 채팅·영상·신고 등은 해당 기능을 이용할 때 처리됩니다. 공개 프로필과 게시물은 다른 회원에게 표시될 수 있습니다.

보유·이용 기간
회원 탈퇴 또는 처리 목적 달성 시까지 보유하고, 불필요해진 정보는 지체 없이 파기합니다. 법령에 따라 별도 보관이 필요한 정보는 해당 법령에서 정한 기간에 한해 분리 보관합니다.

동의 거부 권리
필수 정보의 수집·이용에 동의하지 않을 수 있습니다. 거부 시 회원 식별과 서비스 제공이 불가능하여 가입을 완료할 수 없습니다. 선택 정보를 제공하지 않아도 가입과 기본 서비스 이용이 가능합니다.

권리 행사
회원은 운영자에게 개인정보 열람·정정·삭제 및 처리정지를 요청할 수 있습니다. 프로필 설정에서 제공되는 항목은 직접 수정할 수 있습니다.
운영자: ${OperatorInfo.name}
문의·권리 행사: ${OperatorInfo.email} · ${OperatorInfo.phone}
개인정보 처리 안내: ${OperatorInfo.website}/privacy.html
''';
}
