/**
 * Elle eklenen oyuncular ve kulüp düzeltmeleri. Satır biçimi:  Ad Soyad|Ülke|KULÜP KULÜP ...
 * scripts/build-linkup-players.mjs bu listeyi Wikidata verisiyle birleştirir:
 *  - Aynı adlı ve en az bir ortak kulübü olan oyuncunun eksik kulüpleri eklenir.
 *  - Eşleşmeyen satır yeni oyuncu olarak eklenir.
 * Wikidata'da eksik kalan bir oyuncuyu buraya ekleyip betiği yeniden çalıştırmak yeterlidir.
 */
export const EXTRA_LINES = `
Wayne Rooney|İngiltere|EVE MUN
Steven Gerrard|İngiltere|LIV LAG
Frank Lampard|İngiltere|WHU CHE MCI
Harry Kane|İngiltere|TOT LEI BAY
David Beckham|İngiltere|MUN RMA LAG MIL PSG
Michael Owen|İngiltere|LIV RMA NEW MUN
Raheem Sterling|İngiltere|LIV MCI CHE ARS
Jack Grealish|İngiltere|AVL MCI
Declan Rice|İngiltere|WHU ARS
Jude Bellingham|İngiltere|BVB RMA
Marcus Rashford|İngiltere|MUN AVL BAR
Jadon Sancho|İngiltere|BVB MUN CHE AVL
Trent Alexander-Arnold|İngiltere|LIV RMA
Kyle Walker|İngiltere|TOT MCI
John Terry|İngiltere|CHE AVL
Rio Ferdinand|İngiltere|WHU MUN
Ashley Cole|İngiltere|ARS CHE ROM LAG
Joe Cole|İngiltere|WHU CHE LIV
Peter Crouch|İngiltere|AVL SOU LIV TOT
Jermain Defoe|İngiltere|WHU TOT RAN
Emile Heskey|İngiltere|LEI LIV AVL
Gareth Barry|İngiltere|AVL MCI EVE
James Milner|İngiltere|NEW AVL MCI LIV
Jordan Henderson|İngiltere|LIV AJX
Daniel Sturridge|İngiltere|CHE LIV
Andy Carroll|İngiltere|NEW LIV WHU
Kieran Trippier|İngiltere|TOT ATM NEW
Harry Maguire|İngiltere|LEI MUN
Danny Welbeck|İngiltere|MUN ARS
Theo Walcott|İngiltere|SOU ARS EVE
Alex Oxlade-Chamberlain|İngiltere|SOU ARS LIV BJK
Adam Lallana|İngiltere|SOU LIV
Mason Mount|İngiltere|CHE MUN
Ben Chilwell|İngiltere|LEI CHE
Dele Alli|İngiltere|TOT EVE BJK
Ross Barkley|İngiltere|EVE CHE AVL
Jesse Lingard|İngiltere|MUN WHU
Scott Parker|İngiltere|CHE NEW WHU TOT
Michael Carrick|İngiltere|WHU TOT MUN
Dwight Yorke|Trinidad ve Tobago|AVL MUN
Andy Cole|İngiltere|NEW MUN MCI
Teddy Sheringham|İngiltere|TOT MUN
Alan Shearer|İngiltere|SOU NEW
Les Ferdinand|İngiltere|NEW TOT
Chris Sutton|İngiltere|CHE CEL
David Seaman|İngiltere|ARS MCI
Robbie Fowler|İngiltere|LIV MCI
Cenk Tosun|Türkiye|BJK EVE
Gareth Bale|Galler|SOU TOT RMA
Aaron Ramsey|Galler|ARS JUV RAN
Iker Casillas|İspanya|RMA POR
Xavi Hernández|İspanya|BAR
Andrés Iniesta|İspanya|BAR
Sergio Ramos|İspanya|SEV RMA PSG
Gerard Piqué|İspanya|MUN BAR
David Villa|İspanya|VAL BAR ATM
Fernando Torres|İspanya|ATM LIV CHE MIL
Cesc Fàbregas|İspanya|ARS BAR CHE MON
David Silva|İspanya|VAL MCI RSO
Juan Mata|İspanya|VAL CHE MUN
Xabi Alonso|İspanya|RSO LIV RMA BAY
Pepe Reina|İspanya|BAR VIL LIV NAP BAY MIL AVL LAZ
Álvaro Morata|İspanya|RMA JUV CHE ATM MIL GS
Diego Costa|İspanya|ATM CHE
Jordi Alba|İspanya|VAL BAR MIA
Sergio Busquets|İspanya|BAR MIA
Pedro Rodríguez|İspanya|BAR CHE ROM LAZ
Thiago Alcântara|İspanya|BAR BAY LIV
Isco|İspanya|VAL RMA SEV BET
Jesús Navas|İspanya|SEV MCI
Santi Cazorla|İspanya|VIL ARS
Fernando Llorente|İspanya|ATH JUV SEV TOT NAP
Raúl González|İspanya|RMA SCH
Marcos Alonso|İspanya|FIO CHE BAR
César Azpilicueta|İspanya|OLY CHE ATM
Kepa Arrizabalaga|İspanya|ATH CHE RMA
Marco Asensio|İspanya|RMA PSG FB
Rodri|İspanya|ATM VIL MCI
Ferran Torres|İspanya|VAL MCI BAR
Álvaro Arbeloa|İspanya|LIV RMA
Álvaro Negredo|İspanya|SEV MCI VAL BJK
Mikel Arteta|İspanya|RSO EVE ARS
Dani Alves|Brezilya|SEV BAR JUV PSG
Gianluigi Buffon|İtalya|PAR JUV PSG
Andrea Pirlo|İtalya|INT MIL JUV
Fabio Cannavaro|İtalya|NAP PAR INT JUV RMA
Gennaro Gattuso|İtalya|RAN MIL
Alessandro Nesta|İtalya|LAZ MIL
Filippo Inzaghi|İtalya|ATA JUV MIL
Christian Vieri|İtalya|ATA JUV ATM LAZ INT MIL MON FIO
Roberto Baggio|İtalya|FIO JUV MIL INT
Mario Balotelli|İtalya|INT MCI MIL LIV OLY ADS
Giorgio Chiellini|İtalya|JUV FIO
Leonardo Bonucci|İtalya|INT JUV MIL FB
Daniele De Rossi|İtalya|ROM BOC
Federico Chiesa|İtalya|FIO JUV LIV
Ciro Immobile|İtalya|JUV BVB SEV LAZ BJK
Jorginho|İtalya|NAP CHE ARS
Gianluigi Donnarumma|İtalya|MIL PSG MCI
Sandro Tonali|İtalya|MIL NEW
Moise Kean|İtalya|JUV EVE PSG FIO
Mauro Icardi|Arjantin|INT PSG GS
Gonzalo Higuaín|Arjantin|RMA NAP JUV MIL CHE MIA
Paulo Dybala|Arjantin|JUV ROM
Carlos Tevez|Arjantin|BOC MUN MCI JUV
Sergio Agüero|Arjantin|ATM MCI BAR
Lionel Messi|Arjantin|BAR PSG MIA
Ángel Di María|Arjantin|BEN RMA MUN PSG JUV
Javier Mascherano|Arjantin|RIV WHU LIV BAR
Julián Álvarez|Arjantin|RIV MCI ATM
Lautaro Martínez|Arjantin|INT
Alexis Mac Allister|Arjantin|BOC LIV
Enzo Fernández|Arjantin|RIV BEN CHE
Gabriel Batistuta|Arjantin|RIV BOC FIO ROM INT
Hernán Crespo|Arjantin|RIV PAR LAZ INT CHE MIL
Juan Román Riquelme|Arjantin|BOC BAR VIL
Pablo Zabaleta|Arjantin|MCI WHU
Walter Samuel|Arjantin|ROM RMA INT
Esteban Cambiasso|Arjantin|RIV RMA INT LEI
Ezequiel Lavezzi|Arjantin|NAP PSG
Erik Lamela|Arjantin|RIV ROM TOT SEV
Nicolás Otamendi|Arjantin|POR VAL MCI BEN
Pablo Aimar|Arjantin|RIV VAL BEN
Roberto Ayala|Arjantin|NAP MIL VAL
Juan Sebastián Verón|Arjantin|BOC PAR LAZ MUN CHE INT
Ariel Ortega|Arjantin|RIV VAL PAR
Fernando Redondo|Arjantin|RMA MIL
Claudio Caniggia|Arjantin|RIV ATA ROM BEN BOC RAN
Gabriel Heinze|Arjantin|SPO PSG MUN RMA OLY ROM
Ronaldo Nazário|Brezilya|PSV BAR INT RMA MIL
Ronaldinho|Brezilya|PSG BAR MIL FLA
Kaká|Brezilya|MIL RMA
Rivaldo|Brezilya|BAR MIL
Neymar|Brezilya|SAN BAR PSG ALH
Roberto Carlos|Brezilya|INT RMA FB
Cafu|Brezilya|ROM MIL
Thiago Silva|Brezilya|MIL PSG CHE
Casemiro|Brezilya|RMA POR MUN
Fabinho|Brezilya|MON LIV ALI
Philippe Coutinho|Brezilya|INT LIV BAR BAY AVL
Willian|Brezilya|SHA CHE ARS
David Luiz|Brezilya|BEN CHE PSG ARS FLA
Ramires|Brezilya|BEN CHE
Fernandinho|Brezilya|SHA MCI
Alisson Becker|Brezilya|ROM LIV
Ederson|Brezilya|BEN MCI FB
Gabriel Jesus|Brezilya|MCI ARS
Richarlison|Brezilya|EVE TOT
Raphinha|Brezilya|SPO BAR
Lucas Moura|Brezilya|PSG TOT
Anderson|Brezilya|POR MUN
Elano|Brezilya|SAN SHA MCI GS
Felipe Melo|Brezilya|FIO JUV GS INT
Anderson Talisca|Brezilya|BEN BJK ALN FB
Hulk|Brezilya|POR
Cristiano Ronaldo|Portekiz|SPO MUN RMA JUV ALN
Luís Figo|Portekiz|SPO BAR RMA INT
Rui Costa|Portekiz|BEN FIO MIL
Deco|Portekiz|POR BAR CHE
Ricardo Carvalho|Portekiz|POR CHE RMA MON
Nani|Portekiz|SPO MUN VAL FB LAZ
Bruno Fernandes|Portekiz|SPO MUN
Bernardo Silva|Portekiz|BEN MON MCI
João Cancelo|Portekiz|BEN VAL INT JUV MCI BAY BAR ALH
João Félix|Portekiz|BEN ATM BAR CHE MIL ALN
Rúben Dias|Portekiz|BEN MCI
Pepe|Portekiz|POR RMA BJK
Ricardo Quaresma|Portekiz|SPO BAR POR INT CHE BJK
Hugo Almeida|Portekiz|POR BRE BJK
Renato Sanches|Portekiz|BEN BAY LIL PSG ROM
Vítor Baía|Portekiz|POR BAR
Bruno Alves|Portekiz|POR FB RAN
Raul Meireles|Portekiz|POR LIV CHE FB
Danilo Pereira|Portekiz|POR PSG
Simão Sabrosa|Portekiz|SPO BAR ATM BEN
Zinedine Zidane|Fransa|JUV RMA
Thierry Henry|Fransa|MON JUV ARS BAR
Patrick Vieira|Fransa|MIL ARS JUV INT MCI
Nicolas Anelka|Fransa|ARS RMA PSG LIV MCI FB CHE JUV
Franck Ribéry|Fransa|OLY GS BAY FIO
Karim Benzema|Fransa|OLL RMA ALI
Kylian Mbappé|Fransa|MON PSG RMA
Antoine Griezmann|Fransa|RSO ATM BAR
Paul Pogba|Fransa|MUN JUV MON
N'Golo Kanté|Fransa|LEI CHE ALI
Olivier Giroud|Fransa|ARS CHE MIL LIL
Hugo Lloris|Fransa|OLL TOT
Raphaël Varane|Fransa|RMA MUN
Samir Nasri|Fransa|OLY ARS MCI SEV WHU
Florian Thauvin|Fransa|LIL OLY NEW VAL
Dimitri Payet|Fransa|LIL OLY WHU
Mathieu Valbuena|Fransa|OLY OLL FB
Bafétimbi Gomis|Fransa|OLL OLY ALH GS
Moussa Sow|Fransa|LIL FB
Eric Cantona|Fransa|OLY MUN
Marcel Desailly|Fransa|OLY MIL CHE
Claude Makélélé|Fransa|RMA CHE PSG
Lilian Thuram|Fransa|MON PAR JUV BAR
William Gallas|Fransa|OLY CHE ARS TOT
Tanguy Ndombele|Fransa|OLL TOT NAP GS
David Ginola|Fransa|PSG NEW TOT AVL
Robert Pires|Fransa|OLY ARS VIL
Sylvain Wiltord|Fransa|ARS OLL
Youri Djorkaeff|Fransa|MON PSG INT
Christian Karembeu|Fransa|RMA OLY
Fabien Barthez|Fransa|OLY MON MUN
Emmanuel Petit|Fransa|MON ARS BAR CHE
Jérémy Toulalan|Fransa|OLL MON
Kingsley Coman|Fransa|PSG JUV BAY ALN
Ousmane Dembélé|Fransa|BVB BAR PSG
Aurélien Tchouaméni|Fransa|MON RMA
Adrien Rabiot|Fransa|PSG JUV OLY MIL
Hatem Ben Arfa|Fransa|OLL OLY NEW PSG
Samuel Umtiti|Fransa|OLL BAR
Lucas Hernández|Fransa|ATM BAY PSG
Benjamin Pavard|Fransa|BAY INT OLY
Alphonse Areola|Fransa|PSG WHU
Gaël Clichy|Fransa|ARS MCI IBFK
Bacary Sagna|Fransa|ARS MCI
Samuel Eto'o|Kamerun|RMA BAR INT CHE EVE
Alexandre Song|Kamerun|ARS BAR
Didier Drogba|Fildişi Sahili|OLY CHE GS
Yaya Touré|Fildişi Sahili|MON BAR MCI
Kolo Touré|Fildişi Sahili|ARS MCI LIV
Emmanuel Eboué|Fildişi Sahili|ARS GS
Nicolas Pépé|Fildişi Sahili|LIL ARS TS
Wilfried Zaha|Fildişi Sahili|MUN GS
Emmanuel Adebayor|Togo|MON ARS MCI RMA TOT
Sadio Mané|Senegal|SOU LIV BAY ALN
Demba Ba|Senegal|WHU NEW CHE BJK
Édouard Mendy|Senegal|CHE
Kalidou Koulibaly|Senegal|NAP CHE ALH
Idrissa Gueye|Senegal|AVL EVE PSG
Mohamed Salah|Mısır|CHE FIO ROM LIV
Riyad Mahrez|Cezayir|LEI MCI
Pierre-Emerick Aubameyang|Gabon|MIL MON BVB ARS BAR CHE OLY
Victor Osimhen|Nijerya|LIL NAP GS
Jay-Jay Okocha|Nijerya|PSG FB
Nwankwo Kanu|Nijerya|AJX INT ARS
Michael Essien|Gana|OLL CHE RMA MIL
André Ayew|Gana|OLY WHU
Kevin-Prince Boateng|Gana|TOT BVB MIL SCH BAR FIO BJK
Mohammed Kudus|Gana|AJX WHU TOT
Didier Zokora|Fildişi Sahili|TOT SEV TS
Mehdi Benatia|Fas|ROM BAY JUV
Achraf Hakimi|Fas|RMA BVB INT PSG
Hakim Ziyech|Fas|AJX CHE GS
Noussair Mazraoui|Fas|AJX BAY MUN
Youssef En-Nesyri|Fas|SEV FB
Sofyan Amrabat|Fas|FIO MUN FB
Mario Mandžukić|Hırvatistan|BAY WOB ATM JUV MIL
Luka Modrić|Hırvatistan|TOT RMA MIL
Ivan Rakitić|Hırvatistan|SCH SEV BAR
Ivan Perišić|Hırvatistan|BVB WOB INT BAY TOT
Mateo Kovačić|Hırvatistan|INT RMA CHE MCI
Marcelo Brozović|Hırvatistan|INT ALN
Davor Šuker|Hırvatistan|SEV RMA ARS
Robert Prosinečki|Hırvatistan|RMA BAR SEV
Dejan Lovren|Hırvatistan|OLL SOU LIV
Joško Gvardiol|Hırvatistan|RBL MCI
Domagoj Vida|Hırvatistan|BJK
Dennis Bergkamp|Hollanda|AJX INT ARS
Marco van Basten|Hollanda|AJX MIL
Ruud Gullit|Hollanda|PSV MIL CHE
Frank Rijkaard|Hollanda|AJX MIL
Clarence Seedorf|Hollanda|AJX RMA INT MIL
Edgar Davids|Hollanda|AJX MIL JUV BAR INT TOT
Patrick Kluivert|Hollanda|AJX MIL BAR NEW VAL PSV
Marc Overmars|Hollanda|AJX ARS BAR
Ruud van Nistelrooy|Hollanda|PSV MUN RMA HSV
Arjen Robben|Hollanda|PSV CHE RMA BAY
Robin van Persie|Hollanda|ARS MUN FB
Wesley Sneijder|Hollanda|AJX RMA INT GS
Rafael van der Vaart|Hollanda|AJX HSV RMA TOT
Dirk Kuyt|Hollanda|LIV FB
Klaas-Jan Huntelaar|Hollanda|AJX RMA MIL SCH
Memphis Depay|Hollanda|PSV MUN OLL BAR ATM
Virgil van Dijk|Hollanda|CEL SOU LIV
Frenkie de Jong|Hollanda|AJX BAR
Matthijs de Ligt|Hollanda|AJX JUV BAY MUN
Georginio Wijnaldum|Hollanda|PSV NEW LIV PSG
Daley Blind|Hollanda|AJX MUN
Nigel de Jong|Hollanda|AJX HSV MCI MIL
Mark van Bommel|Hollanda|PSV BAR BAY MIL
Edwin van der Sar|Hollanda|AJX JUV MUN
Giovanni van Bronckhorst|Hollanda|RAN ARS BAR
Jaap Stam|Hollanda|PSV MUN LAZ MIL AJX
Luis Suárez|Uruguay|AJX LIV BAR ATM MIA
Edinson Cavani|Uruguay|NAP PSG MUN VAL BOC
Diego Forlán|Uruguay|MUN VIL ATM INT
Diego Godín|Uruguay|VIL ATM INT
Darwin Núñez|Uruguay|BEN LIV ALH
Fernando Muslera|Uruguay|LAZ GS
Lucas Torreira|Uruguay|ARS FIO ATM GS
Miroslav Klose|Almanya|BRE BAY LAZ
Michael Ballack|Almanya|LEV BAY CHE
Bastian Schweinsteiger|Almanya|BAY MUN
Manuel Neuer|Almanya|SCH BAY
Toni Kroos|Almanya|BAY LEV RMA
Mesut Özil|Almanya|BRE RMA ARS FB
Sami Khedira|Almanya|RMA JUV
Mario Götze|Almanya|BVB BAY PSV
Leroy Sané|Almanya|SCH MCI BAY GS
Serge Gnabry|Almanya|ARS BAY
Kai Havertz|Almanya|LEV CHE ARS
Timo Werner|Almanya|RBL CHE TOT
Antonio Rüdiger|Almanya|ROM CHE RMA
İlkay Gündoğan|Almanya|BVB MCI BAR GS
Jérôme Boateng|Almanya|HSV MCI BAY OLL
Lukas Podolski|Almanya|BAY ARS INT GS
Per Mertesacker|Almanya|BRE ARS
Mats Hummels|Almanya|BAY BVB ROM
André Schürrle|Almanya|LEV CHE WOB BVB
Julian Draxler|Almanya|SCH WOB PSG
Mario Gómez|Almanya|BAY FIO BJK WOB
Lothar Matthäus|Almanya|BAY INT
Jürgen Klinsmann|Almanya|INT MON TOT BAY
Joshua Kimmich|Almanya|RBL BAY
Eden Hazard|Belçika|LIL CHE RMA
Kevin De Bruyne|Belçika|CHE BRE WOB MCI NAP
Romelu Lukaku|Belçika|CHE EVE MUN INT ROM NAP
Thibaut Courtois|Belçika|CHE ATM RMA
Vincent Kompany|Belçika|HSV MCI
Jan Vertonghen|Belçika|AJX TOT BEN
Toby Alderweireld|Belçika|AJX ATM SOU TOT
Dries Mertens|Belçika|PSV NAP GS
Axel Witsel|Belçika|BEN BVB ATM
Marouane Fellaini|Belçika|EVE MUN
Yannick Carrasco|Belçika|MON ATM
Adnan Januzaj|Belçika|MUN BVB SEV RSO
Michy Batshuayi|Belçika|OLY CHE BVB VAL BJK GS FB
Nacer Chadli|Belçika|TOT MON IBFK
Radja Nainggolan|Belçika|ROM INT
Christian Benteke|Belçika|AVL LIV
Simon Mignolet|Belçika|LIV
Zlatan Ibrahimović|İsveç|AJX JUV INT BAR MIL PSG MUN LAG
Henrik Larsson|İsveç|CEL BAR MUN
Robert Lewandowski|Polonya|BVB BAY BAR
Wojciech Szczęsny|Polonya|ARS ROM JUV BAR
Arkadiusz Milik|Polonya|AJX NAP OLY JUV
Piotr Zieliński|Polonya|NAP INT
Andriy Shevchenko|Ukrayna|MIL CHE
Andrey Arshavin|Rusya|ARS
Pavel Nedvěd|Çekya|LAZ JUV
Petr Čech|Çekya|CHE ARS
Tomáš Rosický|Çekya|BVB ARS
Milan Baroš|Çekya|LIV AVL OLL GS
Peter Schmeichel|Danimarka|MUN SPO AVL MCI
Christian Eriksen|Danimarka|AJX TOT INT MUN
Pierre-Emile Højbjerg|Danimarka|BAY SOU TOT OLY
Kasper Schmeichel|Danimarka|MCI LEI CEL
Michael Laudrup|Danimarka|JUV BAR RMA AJX
Brian Laudrup|Danimarka|BAY MIL FIO RAN CHE
Nicklas Bendtner|Danimarka|ARS
Jon Dahl Tomasson|Danimarka|NEW MIL
Hakan Şükür|Türkiye|GS INT PAR
Emre Belözoğlu|Türkiye|GS INT NEW FB IBFK
Arda Turan|Türkiye|GS ATM BAR IBFK
Hamit Altıntop|Türkiye|SCH BAY RMA GS
Nuri Şahin|Türkiye|BVB RMA LIV
Tuncay Şanlı|Türkiye|FB WOB BJK
Rüştü Reçber|Türkiye|FB BAR BJK
Hakan Çalhanoğlu|Türkiye|LEV MIL INT
Arda Güler|Türkiye|FB RMA
Kenan Yıldız|Türkiye|JUV
Merih Demiral|Türkiye|JUV ATA
Çağlar Söyüncü|Türkiye|LEI ATM FB
Cengiz Ünder|Türkiye|ROM LEI OLY FB
Kerem Aktürkoğlu|Türkiye|GS BEN FB
Davinson Sánchez|Kolombiya|AJX TOT GS
Edin Džeko|Bosna-Hersek|WOB MCI ROM INT FB
Dušan Tadić|Sırbistan|SOU AJX FB
Nemanja Matić|Sırbistan|BEN CHE MUN ROM
Aleksandar Kolarov|Sırbistan|LAZ MCI ROM
Nemanja Vidić|Sırbistan|MUN INT
Dejan Stanković|Sırbistan|LAZ INT
Siniša Mihajlović|Sırbistan|ROM LAZ INT
Aleksandar Mitrović|Sırbistan|NEW ALH
Sergej Milinković-Savić|Sırbistan|LAZ ALH
Dušan Vlahović|Sırbistan|FIO JUV
Luka Jović|Sırbistan|BEN RMA MIL FIO
Radamel Falcao|Kolombiya|RIV POR ATM MON MUN CHE GS
James Rodríguez|Kolombiya|POR MON RMA BAY EVE
Juan Cuadrado|Kolombiya|FIO CHE JUV INT
Luis Díaz|Kolombiya|POR LIV BAY
Alexis Sánchez|Şili|BAR ARS MUN INT OLY SEV
Arturo Vidal|Şili|LEV JUV BAY BAR INT
Claudio Bravo|Şili|RSO BAR MCI BET
Iván Zamorano|Şili|SEV RMA INT
Marcelo Salas|Şili|RIV LAZ JUV
Erling Haaland|Norveç|BVB MCI
Martin Ødegaard|Norveç|RMA RSO ARS
Son Heung-min|Güney Kore|HSV LEV TOT
Park Ji-sung|Güney Kore|PSV MUN
Shinji Kagawa|Japonya|BVB MUN
Takumi Minamino|Japonya|LIV MON
Christian Pulisic|ABD|BVB CHE MIL
Tim Howard|ABD|MUN EVE
Clint Dempsey|ABD|TOT
Landon Donovan|ABD|LEV BAY EVE LAG
Javier Hernández|Meksika|MUN RMA LEV WHU SEV LAG
Rafael Márquez|Meksika|MON BAR
Giovani dos Santos|Meksika|BAR TOT LAG
Hirving Lozano|Meksika|PSV NAP
Burak Yılmaz|Türkiye|ESK ANT BJK FB TS GS LIL
Selçuk İnan|Türkiye|TS GS
Volkan Demirel|Türkiye|FB
Nihat Kahveci|Türkiye|BJK RSO VIL
Okan Buruk|Türkiye|GS INT BJK
Emre Aşık|Türkiye|GS FB BJK
Gökhan Gönül|Türkiye|FB BJK
Caner Erkin|Türkiye|INT FB BJK
Mehmet Topal|Türkiye|VAL FB IBFK
Umut Bulut|Türkiye|TS GS KAY
Olcay Şahan|Türkiye|KAS BJK TS
Sergen Yalçın|Türkiye|BJK
Abdülkadir Ömür|Türkiye|TS
Yusuf Yazıcı|Türkiye|TS LIL
Abdülkerim Bardakcı|Türkiye|KON GS
İrfan Can Kahveci|Türkiye|IBFK FB
Gökhan Töre|Türkiye|WHU BJK
Okay Yokuşlu|Türkiye|TS
Zeki Çelik|Türkiye|BUR LIL ROM
Kaan Ayhan|Türkiye|SCH GS
Serdar Aziz|Türkiye|BUR GS FB
Emre Mor|Türkiye|BVB GS KAR FB
Salih Uçan|Türkiye|FB ROM ALA BJK
Deniz Türüç|Türkiye|KAY FB IBFK
Volkan Şen|Türkiye|BUR TS FB
Şener Özbayraklı|Türkiye|BUR FB GS
Aytaç Kara|Türkiye|KAS BJK
Emre Kılınç|Türkiye|SIV GS
Oğulcan Çağlayan|Türkiye|GS RIZ
Muhammet Demir|Türkiye|TS GFK
Halil Akbunar|Türkiye|GOZ
Bülent Korkmaz|Türkiye|GS
Hasan Şaş|Türkiye|GS
Ümit Davala|Türkiye|GS MIL
Fatih Tekke|Türkiye|TS
Gökdeniz Karadeniz|Türkiye|TS
Ferdi Kadıoğlu|Türkiye|FB
Selçuk Şahin|Türkiye|FB
Barış Alper Yılmaz|Türkiye|GS
Halil Dervişoğlu|Türkiye|GS
İlhan Mansız|Türkiye|GEN SAM BJK
Alex de Souza|Brezilya|PAR FB
Fernandão|Brezilya|FB
Deivid|Brezilya|FB
Giuliano|Brezilya|FB
Diego Lugano|Uruguay|FB
Lincoln|Brezilya|GS
Mario Jardel|Brezilya|POR SPO GS
Fred|Brezilya|SHA MUN FB
Luiz Gustavo|Brezilya|BAY WOB OLY FB
Josef de Souza|Brezilya|FB BJK
Diego Ribas|Brezilya|POR BRE JUV WOB ATM FB FLA
Dedé|Brezilya|ESK
Guti|İspanya|RMA BJK
Roberto Soldado|İspanya|VAL TOT VIL FB
Fabio Borini|İtalya|ROM CHE LIV MIL KAR
Simon Kjær|Danimarka|LIL ROM FB SEV ATA MIL
Martin Škrtel|Slovakya|LIV FB
Mehmet Aurélio|Türkiye|FB BET
Pierre van Hooijdonk|Hollanda|BEN CEL FB
Gregory van der Wiel|Hollanda|AJX PSG FB
Ryan Babel|Hollanda|AJX LIV BJK GS EYU
Jeremain Lens|Hollanda|PSV BJK
Mateja Kežman|Sırbistan|PSV CHE ATM FB
Elvir Baljić|Bosna-Hersek|RMA FB
Amir Hadžiahmetović|Bosna-Hersek|KON BJK
Harry Kewell|Avustralya|LIV GS
Atiba Hutchinson|Kanada|PSV BJK
Johan Elmander|İsveç|GS
Pierre Webó|Kamerun|FB IBFK
Vincent Aboubakar|Kamerun|POR BJK ALN
M'Baye Diagne|Senegal|GS BJK
Cherif Ndiaye|Senegal|GOZ
Enner Valencia|Ekvador|WHU FB
Max Kruse|Almanya|BRE WOB FB
Kerem Demirbay|Almanya|GS
Victor Nelsson|Danimarka|GS
Carlo Holse|Danimarka|SAM
Papiss Cissé|Senegal|NEW ALA
Arouna Koné|Fildişi Sahili|EVE SIV
Sofiane Feghouli|Cezayir|VAL WHU GS
Rachid Ghezzal|Cezayir|MON LEI BJK
Younès Belhanda|Fas|GS ADS
Vedat Muriqi|Kosova|RIZ FB LAZ
Gheorghe Hagi|Romanya|RMA BAR GS
Gheorghe Popescu|Romanya|TOT BAR GS
Bogdan Stancu|Romanya|GEN GS BUR
Alexandru Maxim|Romanya|GFK
Ondřej Čelůstka|Çekya|TS ANT
Milan Škoda|Çekya|RIZ
Nejc Skubic|Slovenya|KON
Georges-Kévin N'Koudou|Fransa|OLY TOT BJK
Custódio|Portekiz|AKH
Junior Morais|Romanya|ANK
Ayoub El Kaabi|Fas|HAT
Aaron Boupendza|Gabon|HAT
`;
