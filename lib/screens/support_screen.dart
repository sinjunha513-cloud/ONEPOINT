import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../config/operator_info.dart';

class SupportScreen extends StatelessWidget {
  const SupportScreen({super.key});
  Future<void> _open(BuildContext context, Uri uri) async {
    try {
      if (await launchUrl(uri, mode: LaunchMode.externalApplication)) return;
    } catch (_) {}
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('연결하지 못했습니다. 표시된 연락처로 문의해 주세요.')));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('고객지원·이용 안내')),
      body: ListView(padding: const EdgeInsets.all(20), children: [
        const Text(OperatorInfo.name,
            style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold)),
        const SizedBox(height: 16),
        ListTile(
            leading: const Icon(Icons.email_outlined),
            title: const Text('이메일 문의'),
            subtitle: const SelectableText(OperatorInfo.email),
            onTap: () => _open(
                context, Uri(scheme: 'mailto', path: OperatorInfo.email))),
        ListTile(
            leading: const Icon(Icons.call_outlined),
            title: const Text('전화 문의'),
            subtitle: const SelectableText(OperatorInfo.phone),
            onTap: () => _open(
                context,
                Uri(
                    scheme: 'tel',
                    path: OperatorInfo.phone.replaceAll('-', '')))),
        const Padding(
            padding: EdgeInsets.symmetric(vertical: 16),
            child: Text('문의 내용과 답변받을 이메일을 알려주세요. 비밀번호·인증번호는 보내지 마세요.')),
        for (final item in const [
          ('이용약관', 'terms.html'),
          ('개인정보 처리 안내', 'privacy.html'),
          ('취소·환불 안내', 'refund.html'),
          ('회원탈퇴 안내', 'account-deletion.html')
        ])
          ListTile(
              title: Text(item.$1),
              trailing: const Icon(Icons.open_in_new, size: 18),
              onTap: () => _open(
                  context, Uri.parse('${OperatorInfo.website}/${item.$2}'))),
      ]));
}
