import 'package:flutter/material.dart';
import '../services/payment_service.dart';

class PayoutControls extends StatefulWidget {
  const PayoutControls(
      {super.key,
      required this.payment,
      required this.service,
      required this.onChanged});
  final Map<String, dynamic> payment;
  final PaymentService service;
  final Future<void> Function() onChanged;
  @override
  State<PayoutControls> createState() => _PayoutControlsState();
}

class _PayoutControlsState extends State<PayoutControls> {
  Map<String, dynamic>? _readiness, _seller;
  bool _busy = false, _failedVerified = false;
  String? _error;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final readiness = await widget.service.payoutReadiness();
      final seller = await widget.service
          .payoutSeller(widget.payment['instructorUid'] as String);
      if (mounted) {
        setState(() {
          _readiness = readiness;
          _seller = seller;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _error = '정산 연결 상태를 확인하지 못했습니다.');
    }
  }

  Future<void> _action(String name, Map<String, dynamic> data) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final result = await widget.service.call(name, data);
      if (mounted) {
        setState(() => _failedVerified = result['status'] == 'failed');
      }
      await _load();
      await widget.onChanged();
    } catch (e) {
      if (mounted) setState(() => _error = paymentError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _link() async {
    final controller = TextEditingController();
    final id = await showDialog<String>(
        context: context,
        builder: (context) => AlertDialog(
              title: const Text('코치 정산 셀러 연결'),
              content: SingleChildScrollView(
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                const Text('토스 상점에서 아래 참조번호로 등록하고 본인확인을 마친 셀러 ID를 입력하세요.'),
                SelectableText(_seller?['refSellerId'] as String? ?? ''),
                TextField(
                    controller: controller,
                    maxLength: 100,
                    decoration: const InputDecoration(labelText: '셀러 ID')),
              ])),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('취소')),
                FilledButton(
                    onPressed: () =>
                        Navigator.pop(context, controller.text.trim()),
                    child: const Text('검증 후 연결'))
              ],
            ));
    controller.dispose();
    if (id == null || id.isEmpty) return;
    await _action('linkPayoutSeller',
        {'coachUid': widget.payment['instructorUid'], 'sellerId': id});
  }

  Future<void> _pay() async {
    final approved = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
              title: const Text('코치 정산 지급 요청'),
              content: Text(
                  '${widget.payment['instructorName'] ?? '코치'}에게 ${widget.payment['netCoachAmount'] ?? widget.payment['coachAmount']}원을 지급 요청합니다. 서버가 완료 확인·보류 기간·본인확인·환불 상태를 다시 검증합니다.'),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(context, false),
                    child: const Text('취소')),
                FilledButton(
                    onPressed: () => Navigator.pop(context, true),
                    child: const Text('지급 요청'))
              ],
            ));
    if (approved != true) return;
    await _action(_failedVerified ? 'retryCoachPayout' : 'requestCoachPayout',
        {'paymentId': widget.payment['paymentId']});
  }

  @override
  Widget build(BuildContext context) {
    final enabled = _readiness?['enabled'] == true;
    final status = widget.payment['payoutStatus'];
    return Card(
        child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('코치 계좌 지급',
                      style: TextStyle(fontWeight: FontWeight.bold)),
                  const SizedBox(height: 8),
                  Text(enabled
                      ? '완료 확인 후 ${_readiness?['payoutHoldDays']}일 경과 및 운영자 검토 필요'
                      : '정산 계약과 운영 기준을 확인한 뒤 지급 기능이 제공됩니다.'),
                  if (_error != null) Text(_error!),
                  if (_busy) const LinearProgressIndicator(),
                  if (enabled) ...[
                    Text(
                        '셀러 본인확인: ${_seller?['connected'] == true ? '연결됨' : '연결 필요'}'),
                    OutlinedButton(
                        onPressed: _busy ? null : _link,
                        child: const Text('정산 셀러 검증·연결')),
                    if (_seller?['connected'] == true &&
                        (status == 'ready' || _failedVerified))
                      FilledButton(
                          onPressed: _busy ? null : _pay,
                          child: Text(_failedVerified
                              ? '실패 확인된 지급 다시 요청'
                              : '정산 지급 요청')),
                  ],
                  if (status == 'processing' || status == 'held')
                    OutlinedButton(
                        onPressed: _busy
                            ? null
                            : () => _action('reconcileCoachPayout',
                                {'paymentId': widget.payment['paymentId']}),
                        child: const Text('지급 결과 재확인')),
                ])));
  }
}
