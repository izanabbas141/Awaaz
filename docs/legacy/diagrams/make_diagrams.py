from pathlib import Path
from xml.etree.ElementTree import Element,SubElement,ElementTree
import subprocess
root=Path(__file__).parent
diagrams={
'01-components': ([('Browser owner',0,0),('Browser customer',2,0),('Express API / JWT',1,1),('Socket.IO',3,1),('Kafka bus',0,2),('Pipeline + AI',0,3),('Executor',1,3),('Notifications',2,3),('MongoDB',1,4),('Redis',2,4),('Audit',3,3)],[(0,2),(1,2),(2,3),(2,4),(4,5),(4,6),(4,7),(4,10),(5,4),(6,8),(6,4),(7,3),(2,8),(2,9),(10,8)]),
'02-voice-sequence': ([('Record audio',0,0),('API: validate, save',0,1),('Kafka: received',0,2),('Whisper: transcript',0,3),('Qwen: translation',1,3),('Qwen: action JSON',2,3),('Zod: validate',3,3),('Owner: review',3,2),('Confirm / cancel',3,1),('Executor: transaction',3,0)],[(0,1),(1,2),(2,3),(3,4),(4,5),(5,6),(6,7),(7,8),(8,9)]),
'03-kafka-flow': ([('API',0,0),('voice.command.received',1,0),('Pipeline group',2,0),('command.interpreted',3,0),('Owner confirms',0,1),('command.confirmed',1,1),('Executor group',2,1),('business.domain',3,1),('Notification group',3,2),('Audit group',1,2),('Retry (3 attempts)',2,3),('business.dead-letter',3,3)],[(0,1),(1,2),(2,3),(4,5),(5,6),(6,7),(7,8),(1,9),(3,9),(5,9),(7,9),(6,10),(10,11)]),
'04-data-model': ([('Business / tenantId',1,0),('Customer / tenantId',0,1),('Command / tenantId',2,1),('Invoice / customerId',0,2),('Payment / invoiceId',0,3),('Reminder / customerId',1,2),('Notification / customerId',2,2),('Stock / tenantId',3,1),('Event + Processed',3,2),('OTP / Session (global)',2,3)],[(0,1),(0,2),(0,7),(1,3),(3,4),(1,5),(1,6),(0,8)]),
'05-deployment': ([('Owner/customer browser',1,0),('App :3000',1,1),('Mongo replica set',0,2),('Kafka KRaft',1,2),('Redis',2,2),('ASR :8000',0,3),('Ollama :11434',2,3),('Docker Compose network',1,4)],[(0,1),(1,2),(1,3),(1,4),(1,5),(1,6),(2,7),(3,7),(4,7),(5,7),(6,7)])
}
for key,(nodes,edges) in diagrams.items():
    mx=Element('mxfile',host='app.diagrams.net'); dg=SubElement(mx,'diagram',name=key); model=SubElement(dg,'mxGraphModel',grid='1',gridSize='10',page='1',pageWidth='1050',pageHeight='900'); tree=SubElement(model,'root');SubElement(tree,'mxCell',id='0');SubElement(tree,'mxCell',id='1',parent='0')
    for i,(label,x,y) in enumerate(nodes):
        cell=SubElement(tree,'mxCell',id=str(i+2),value=label,style='rounded=1;whiteSpace=wrap;html=1;fillColor=#dae8dc;strokeColor=#32664f;fontSize=13;',vertex='1',parent='1');SubElement(cell,'mxGeometry',x=str(20+x*230),y=str(20+y*110),width='200',height='65',**{'as':'geometry'})
    for j,(a,b) in enumerate(edges):
        cell=SubElement(tree,'mxCell',id='e'+str(j),edge='1',parent='1',source=str(a+2),target=str(b+2),style='endArrow=block;rounded=1;strokeColor=#527465;');SubElement(cell,'mxGeometry',relative='1',**{'as':'geometry'})
    ElementTree(mx).write(root/(key+'.drawio'),encoding='utf-8',xml_declaration=True)
    dot='digraph G { graph [rankdir=TB,bgcolor="white",pad=0.2,nodesep=0.35,ranksep=0.45]; node [shape=box,style="rounded,filled",fillcolor="#e4efe5",color="#32664f",fontname="DejaVu Sans",fontsize=11,margin=0.13]; edge [color="#527465"];\n'
    for i,(label,x,y) in enumerate(nodes):dot+=f'n{i}[label="{label}"];\n'
    for a,b in edges:dot+=f'n{a}->n{b};\n'
    for y in ([] if key=='03-kafka-flow' else sorted(set(n[2] for n in nodes))):dot+='{rank=same; '+';'.join('n'+str(i) for i,n in enumerate(nodes) if n[2]==y)+';}\n'
    dot+='}';subprocess.run(['dot','-Tpng','-Gdpi=145','-o',str(root/(key+'.png'))],input=dot.encode(),check=True)
