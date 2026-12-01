import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.resolve(here, '../../src/levels/river_road/assets');

if (typeof globalThis.FileReader === 'undefined') {
	globalThis.FileReader = class FileReader {
		readAsArrayBuffer(blob) {
			blob.arrayBuffer().then((buffer) => {
				this.result = buffer;
				this.onloadend?.();
			});
		}

		readAsDataURL(blob) {
			blob.arrayBuffer().then((buffer) => {
				this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(buffer).toString('base64')}`;
				this.onloadend?.();
			});
		}
	};
}

const material = (name, color, metalness, roughness, emissive = 0x000000, emissiveIntensity = 0) =>
	new THREE.MeshStandardMaterial({ name, color, metalness, roughness, emissive, emissiveIntensity });

const mats = {
	limestone: material('Solterre Warm Limestone', 0xc7baa1, 0.12, 0.82),
	marble: material('Solterre Pale Marble', 0xe3d9c5, 0.16, 0.56),
	gold: material('Bormes Anodized Gold', 0xb78a3b, 0.78, 0.32),
	bronze: material('Aged Bronze', 0x72552f, 0.78, 0.5),
	royalBlue: material('Royal Security Enamel', 0x35505b, 0.52, 0.42),
	glassBlue: material('Smoked Blue Glass', 0x33485d, 0.34, 0.28),
	glassWine: material('Smoked Wine Glass', 0x654148, 0.3, 0.32),
	oxBlood: material('Saint-Germain Oxblood Linen', 0x54272b, 0.04, 0.91),
	medical: material('Royal Field Medical Enamel', 0xe2ddcb, 0.18, 0.48),
	medicalGreen: material('Medical Kit Green Enamel', 0x55725f, 0.34, 0.48),
	black: material('Bonalato Matte Armor', 0x171b1e, 0.62, 0.64),
	blackEdge: material('Bonalato Graphite Edges', 0x30363a, 0.78, 0.4),
	steel: material('Brushed Siege Steel', 0x555b5d, 0.84, 0.38),
	warning: material('Bonalato Amber Warning', 0xb87519, 0.38, 0.4, 0x4c2305, 0.8),
	red: material('Bonalato Red Status', 0xa52c26, 0.35, 0.38, 0x45100c, 0.9),
};

function addMesh(parent, name, geometry, mat, position, rotation = [0, 0, 0]) {
	const mesh = new THREE.Mesh(geometry, mat);
	mesh.name = name;
	mesh.position.set(...position);
	mesh.rotation.set(...(rotation ?? [0, 0, 0]));
	mesh.castShadow = true;
	mesh.receiveShadow = true;
	parent.add(mesh);
	return mesh;
}

function addBox(parent, name, size, mat, position, rotation = [0, 0, 0]) {
	return addMesh(parent, name, new THREE.BoxGeometry(...size), mat, position, rotation);
}

function addCylinder(parent, name, radiusTop, radiusBottom, height, mat, position, rotation = [0, 0, 0], segments = 16) {
	return addMesh(parent, name, new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), mat, position, rotation);
}

function addBetween(parent, name, start, end, radius, mat, segments = 10) {
	const a = new THREE.Vector3(...start);
	const b = new THREE.Vector3(...end);
	const direction = new THREE.Vector3().subVectors(b, a);
	const mesh = new THREE.Mesh(
		new THREE.CylinderGeometry(radius, radius, direction.length(), segments),
		mat,
	);
	mesh.name = name;
	mesh.position.copy(a).add(b).multiplyScalar(0.5);
	mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
	mesh.castShadow = true;
	mesh.receiveShadow = true;
	parent.add(mesh);
	return mesh;
}

function addSunburst(parent, center, radius, count, mat, beamWidth = 0.12) {
	const [cx, cy, cz] = center;
	addMesh(parent, 'Solar_Rosette_Ring', new THREE.TorusGeometry(radius * 0.72, 0.07, 8, 32), mat, center);
	addMesh(parent, 'Solar_Rosette_Core', new THREE.SphereGeometry(radius * 0.22, 12, 8), mat, center);
	for (let index = 0; index < count; index++) {
		const angle = (Math.PI * 2 * index) / count;
		const length = radius * (index % 2 === 0 ? 0.58 : 0.4);
		const x = cx + Math.sin(angle) * radius * 1.02;
		const y = cy + Math.cos(angle) * radius * 1.02;
		addBox(
			parent,
			`Solar_Ray_${index + 1}`,
			[beamWidth, length, 0.09],
			mat,
			[x, y, cz],
			[0, 0, -angle],
		);
	}
}

function buildSolarArch(root) {
	const halfSpan = 4.55;
	for (const side of [-1, 1]) {
		const x = side * halfSpan;
		addBox(root, `Sun_Arch_Plinth_${side}`, [1.45, 0.46, 1.36], mats.marble, [x, 0.23, 0]);
		addBox(root, `Sun_Arch_Base_Gold_${side}`, [1.18, 0.14, 1.14], mats.gold, [x, 0.52, 0]);
		addBox(root, `Sun_Arch_Pier_${side}`, [0.86, 3.5, 0.95], mats.limestone, [x, 2.3, 0]);
		addBox(root, `Sun_Arch_Pier_Inset_${side}`, [0.28, 2.7, 0.07], mats.marble, [x, 2.25, 0.51]);
		for (let flute = -1; flute <= 1; flute++) {
			addBox(root, `Sun_Arch_Flute_${side}_${flute}`, [0.065, 2.85, 0.045], mats.gold, [x + flute * 0.23, 2.24, 0.56]);
		}
		addBox(root, `Sun_Arch_Capital_${side}`, [1.25, 0.34, 1.25], mats.marble, [x, 4.18, 0]);
		addBox(root, `Sun_Arch_Capital_Band_${side}`, [1.36, 0.11, 1.32], mats.gold, [x, 4.39, 0]);
		addBox(root, `Sun_Arch_Upper_Block_${side}`, [1.5, 0.84, 1.38], mats.limestone, [x, 4.82, 0]);
	}

	addBox(root, 'Sun_Arch_Entablature', [10.8, 0.62, 1.48], mats.marble, [0, 5.34, 0]);
	addBox(root, 'Sun_Arch_Gilded_Entablature', [10.5, 0.12, 1.54], mats.gold, [0, 5.02, 0]);
	const pediment = new THREE.Shape();
	pediment.moveTo(-5.45, 0);
	pediment.lineTo(5.45, 0);
	pediment.lineTo(0.4, 1.6);
	pediment.lineTo(-4.55, 1.05); // siege loss: an incomplete upper edge
	pediment.closePath();
	addMesh(root, 'Sun_Arch_Broken_Pediment', new THREE.ExtrudeGeometry(pediment, { depth: 0.58, bevelEnabled: false }), mats.limestone, [0, 5.62, -0.29]);
	addBox(root, 'Pediment_Gold_Rule_Left', [4.15, 0.09, 0.09], mats.gold, [-3.05, 5.77, 0.34], [0, 0, -0.17]);
	addBox(root, 'Pediment_Gold_Rule_Right', [2.85, 0.09, 0.09], mats.gold, [2.95, 5.62, 0.34], [0, 0, 0.16]);
	addSunburst(root, [0, 5.9, 0.47], 0.61, 12, mats.gold, 0.1);
	for (const [x, z, rotation] of [[-5.7, 0.4, -0.12], [5.4, -0.1, 0.2], [2.0, -0.48, -0.28]]) {
		addBox(root, `Fallen_Gilt_Fragment_${x}`, [0.7, 0.12, 0.17], mats.gold, [x, 0.13, z], [0, 0, rotation]);
	}
}

function buildRoyalConsole(root) {
	addBox(root, 'Console_Foot', [0.96, 0.18, 0.82], mats.blackEdge, [0, 0.09, 0]);
	addBox(root, 'Console_Plinth', [0.72, 0.34, 0.62], mats.marble, [0, 0.33, 0]);
	addBox(root, 'Console_Gold_Collar', [0.78, 0.09, 0.67], mats.gold, [0, 0.53, 0]);
	addBox(root, 'Console_Pedestal', [0.38, 0.62, 0.35], mats.limestone, [0, 0.88, -0.08]);
	addBox(root, 'Console_Head', [0.88, 0.42, 0.36], mats.blackEdge, [0, 1.36, 0.04], [-0.2, 0, 0]);
	addBox(root, 'Console_Enamel_Face', [0.69, 0.22, 0.045], mats.royalBlue, [0, 1.39, 0.25], [-0.2, 0, 0]);
	addBox(root, 'Console_Status_Slit', [0.36, 0.055, 0.025], mats.warning, [0, 1.4, 0.28], [-0.2, 0, 0]);
	for (const side of [-1, 1]) {
		addBetween(root, `Console_Grip_${side}`, [side * 0.48, 1.3, 0.05], [side * 0.48, 1.64, 0.05], 0.042, mats.gold, 8);
		addBox(root, `Console_Side_Plate_${side}`, [0.08, 0.4, 0.36], mats.gold, [side * 0.48, 1.35, -0.08]);
	}
	addBox(root, 'Console_Sun_Stamp', [0.24, 0.1, 0.025], mats.gold, [0, 0.82, 0.11]);
}

function buildBonalatoRelay(root) {
	addBox(root, 'Relay_Armored_Foot', [2.8, 0.34, 2.5], mats.black, [0, 0.17, 0]);
	addBox(root, 'Relay_Upper_Foot', [2.24, 0.22, 2.1], mats.blackEdge, [0, 0.43, 0]);
	for (const side of [-1, 1]) {
		addBox(root, `Relay_Anchor_Shoe_${side}`, [0.42, 0.3, 0.62], mats.steel, [side * 1.12, 0.58, 0]);
		addBox(root, `Relay_Armor_Fin_${side}`, [0.45, 2.9, 0.98], mats.black, [side * 0.76, 2.1, 0], [0, 0, side * -0.08]);
		addBox(root, `Relay_Amber_Stripe_${side}`, [0.055, 2.15, 0.04], mats.warning, [side * 0.99, 2.0, 0.51]);
		addBetween(root, `Relay_Diagonal_Brace_${side}`, [side * 1.05, 0.6, -0.6], [side * 0.4, 3.1, -0.3], 0.075, mats.steel, 8);
	}
	addBox(root, 'Relay_Central_Mast', [0.56, 3.25, 0.62], mats.blackEdge, [0, 2.12, 0]);
	addBox(root, 'Relay_Operator_Block', [1.65, 0.96, 1.04], mats.black, [0, 3.5, 0]);
	addBox(root, 'Relay_Operator_Face', [1.18, 0.36, 0.055], mats.blackEdge, [0, 3.52, 0.55]);
	addCylinder(root, 'Relay_Radar_Pedestal', 0.56, 0.62, 0.28, mats.steel, [0, 4.12, 0], null, 12);
	addMesh(root, 'Relay_Radar_Dish', new THREE.ConeGeometry(0.96, 0.46, 8, 1, true), mats.blackEdge, [0, 4.47, 0], [Math.PI, 0, 0]);
	addCylinder(root, 'Relay_Radar_Hub', 0.2, 0.2, 0.22, mats.warning, [0, 4.63, 0], null, 10);
	for (let index = 0; index < 4; index++) {
		const angle = (Math.PI * 2 * index) / 4;
		const start = [Math.cos(angle) * 0.62, 4.4, Math.sin(angle) * 0.62];
		const end = [Math.cos(angle) * 1.35, 5.25, Math.sin(angle) * 1.35];
		addBetween(root, `Relay_Antenna_${index + 1}`, start, end, 0.035, mats.steel, 6);
		addMesh(root, `Relay_Antenna_Lamp_${index + 1}`, new THREE.SphereGeometry(0.085, 8, 6), mats.red, end);
	}
}

function buildBlastDoorFrame(root) {
	for (const side of [-1, 1]) {
		const x = side * 3.55;
		addBox(root, `Bonalato_Jamb_${side}`, [0.92, 4.18, 1.35], mats.black, [x, 2.09, 0]);
		addBox(root, `Bonalato_Jamb_InnerPlate_${side}`, [0.24, 3.28, 0.16], mats.blackEdge, [x - side * 0.4, 2.08, 0.74]);
		addBox(root, `Bonalato_Jamb_Warning_${side}`, [0.11, 2.6, 0.07], mats.warning, [x + side * 0.38, 2.1, 0.73]);
		addBox(root, `Bonalato_Base_Shoe_${side}`, [1.55, 0.36, 1.68], mats.steel, [x, 0.18, 0]);
		addBetween(root, `Bonalato_Braced_Spur_${side}`, [x, 0.55, -0.42], [x - side * 0.46, 3.9, -0.42], 0.19, mats.blackEdge, 6);
	}
	addBox(root, 'Bonalato_Overhead_Beam', [8.2, 0.72, 1.55], mats.black, [0, 4.0, 0]);
	addBox(root, 'Bonalato_Overhead_Armor', [7.7, 0.24, 1.66], mats.steel, [0, 4.48, 0]);
	addBox(root, 'Bonalato_Overhead_Warning', [5.4, 0.1, 0.06], mats.warning, [0, 4.51, 0.86]);
	for (let index = -2; index <= 2; index++) {
		addBox(root, `Bonalato_Beam_Rivet_${index + 3}`, [0.14, 0.14, 0.08], mats.blackEdge, [index * 1.42, 4.04, 0.84]);
	}
	// Open center leaves room for the scripted gate and Adrienne's stand.
}

function buildShatteredSolarWindow(root) {
	const centerY = 2.66;
	const radius = 1.72;
	addBox(root, 'RoseWindow_Backplate', [6.35, 4.3, 0.24], mats.limestone, [0, 2.22, -0.14]);
	addMesh(root, 'RoseWindow_Gold_Outer_Ring', new THREE.TorusGeometry(radius, 0.12, 8, 40), mats.gold, [0, centerY, 0.12]);
	addMesh(root, 'RoseWindow_Inner_Ring', new THREE.TorusGeometry(radius * 0.53, 0.075, 8, 32), mats.gold, [0, centerY, 0.15]);
	for (let index = 0; index < 12; index++) {
		const angle = (Math.PI * 2 * index) / 12;
		const a = [Math.sin(angle) * radius * 0.5, centerY + Math.cos(angle) * radius * 0.5, 0.15];
		const b = [Math.sin(angle) * radius * 0.96, centerY + Math.cos(angle) * radius * 0.96, 0.15];
		addBetween(root, `RoseWindow_Radial_Mullion_${index + 1}`, a, b, 0.045, mats.gold, 6);
		if (![2, 3, 8].includes(index)) {
			const startAngle = angle;
			const endAngle = angle + (Math.PI * 2) / 12;
			const pane = new THREE.Shape();
			pane.moveTo(Math.sin(startAngle) * radius * 0.53, Math.cos(startAngle) * radius * 0.53);
			pane.lineTo(Math.sin(startAngle) * radius * 0.96, Math.cos(startAngle) * radius * 0.96);
			pane.lineTo(Math.sin(endAngle) * radius * 0.96, Math.cos(endAngle) * radius * 0.96);
			pane.lineTo(Math.sin(endAngle) * radius * 0.53, Math.cos(endAngle) * radius * 0.53);
			pane.closePath();
			addMesh(root, `RoseWindow_Blue_Glass_${index + 1}`, new THREE.ShapeGeometry(pane), mats.glassBlue, [0, centerY, 0.17]);
		}
	}
	addSunburst(root, [0, centerY, 0.22], radius * 0.25, 10, mats.gold, 0.08);
	addBox(root, 'RoseWindow_Broken_Lower_Sill', [4.2, 0.2, 0.5], mats.marble, [0, 0.1, 0]);
	addBox(root, 'RoseWindow_Lost_Panel_Debris_A', [0.76, 0.12, 0.48], mats.glassWine, [-2.45, 0.13, 0.44], [0, 0.2, -0.16]);
	addBox(root, 'RoseWindow_Lost_Panel_Debris_B', [0.55, 0.1, 0.36], mats.glassBlue, [2.5, 0.12, -0.22], [0, -0.28, 0.08]);
}

function buildFloodgateWheel(root) {
	addBox(root, 'Wheel_Base_Plate', [1.8, 0.2, 0.86], mats.blackEdge, [0, 0.1, 0]);
	addBox(root, 'Wheel_Foot', [0.9, 0.36, 0.7], mats.steel, [0, 0.36, -0.1]);
	addBox(root, 'Wheel_Riser', [0.36, 1.1, 0.42], mats.black, [0, 0.99, -0.16]);
	addBox(root, 'Wheel_Hub_Backplate', [1.3, 1.45, 0.2], mats.black, [0, 1.42, -0.35]);
	addMesh(root, 'Floodgate_Handwheel_Rim', new THREE.TorusGeometry(0.66, 0.09, 8, 24), mats.gold, [0, 1.48, 0.04]);
	addCylinder(root, 'Floodgate_Handwheel_Hub', 0.16, 0.16, 0.28, mats.steel, [0, 1.48, 0.05], [Math.PI / 2, 0, 0], 12);
	for (let index = 0; index < 6; index++) {
		const angle = (Math.PI * 2 * index) / 6;
		const endX = Math.sin(angle) * 0.62;
		const endY = 1.48 + Math.cos(angle) * 0.62;
		addBetween(root, `Floodgate_Handwheel_Spoke_${index + 1}`, [0, 1.48, 0.04], [endX, endY, 0.04], 0.035, mats.steel, 6);
		addCylinder(root, `Floodgate_Grip_${index + 1}`, 0.045, 0.045, 0.32, mats.blackEdge, [endX, endY, 0.04], [0, 0, -angle], 8);
	}
	addBox(root, 'Floodgate_Status_Ceramic', [0.4, 0.24, 0.08], mats.marble, [0.0, 0.48, 0.42]);
	addBox(root, 'Floodgate_Status_Amber', [0.21, 0.055, 0.03], mats.warning, [0.0, 0.48, 0.47]);
}

function buildMooringPost(root) {
	addBox(root, 'Mooring_Limestone_Foot', [1.45, 0.35, 1.4], mats.limestone, [0, 0.18, 0]);
	addBox(root, 'Mooring_Gold_Base_Band', [0.9, 0.12, 0.9], mats.gold, [0, 0.43, 0]);
	addCylinder(root, 'Mooring_Post', 0.22, 0.3, 0.86, mats.blackEdge, [0, 0.9, 0], null, 12);
	addCylinder(root, 'Mooring_Cap', 0.39, 0.22, 0.23, mats.steel, [0, 1.42, 0], null, 12);
	addBetween(root, 'Mooring_Horn_Left', [-0.22, 1.16, 0], [-0.5, 1.45, 0], 0.095, mats.steel, 8);
	addBetween(root, 'Mooring_Horn_Right', [0.22, 1.16, 0], [0.5, 1.45, 0], 0.095, mats.steel, 8);
	addBox(root, 'Mooring_Status_Amber', [0.12, 0.14, 0.055], mats.warning, [0, 0.9, 0.29]);
}

function buildBanquetWreckage(root) {
	const lean = 0.48;
	addBox(root, 'Banquet_Tilted_Marble_Top', [3.15, 0.18, 1.42], mats.marble, [0, 0.91, 0], [0.04, 0, lean]);
	addBox(root, 'Banquet_Gilded_Table_Edge', [3.0, 0.075, 0.06], mats.gold, [0, 0.91, 0.72], [0.04, 0, lean]);
	addBox(root, 'Banquet_Oxblood_Cloth', [2.7, 0.035, 1.05], mats.oxBlood, [0.02, 1.03, -0.02], [0.04, 0, lean]);
	addBox(root, 'Banquet_Fallen_Leg_A', [0.14, 0.74, 0.14], mats.limestone, [-1.25, 0.32, -0.48], [0, 0, -0.52]);
	addBox(root, 'Banquet_Fallen_Leg_B', [0.14, 0.63, 0.14], mats.limestone, [1.12, 0.28, 0.47], [0, 0, 0.72]);
	addBox(root, 'Banquet_Gold_Trim_Fragment', [0.76, 0.08, 0.1], mats.gold, [1.52, 0.12, -0.6], [0, 0, -0.24]);
	addCylinder(root, 'Banquet_Broken_Plate', 0.28, 0.21, 0.035, mats.marble, [-1.45, 0.04, 0.7], [0.22, 0.12, 0.08], 10);
	addCylinder(root, 'Banquet_Fallen_Goblet', 0.07, 0.12, 0.22, mats.gold, [1.3, 0.12, -0.73], [0.3, 0, 0.78], 8);
	addMesh(root, 'Banquet_Blue_Glass_Fragment', new THREE.DodecahedronGeometry(0.16, 0), mats.glassBlue, [-1.1, 0.12, -0.78], [0.2, 0.3, 0.5]);
}

function buildFieldStretcher(root) {
	addBox(root, 'Stretcher_Medical_Canvas', [2.25, 0.12, 0.78], mats.oxBlood, [0, 0.7, 0]);
	addBox(root, 'Stretcher_Frame_Long', [2.48, 0.09, 0.1], mats.blackEdge, [0, 0.64, -0.43]);
	addBox(root, 'Stretcher_Frame_Long_Opposite', [2.48, 0.09, 0.1], mats.blackEdge, [0, 0.64, 0.43]);
	for (const side of [-1, 1]) {
		addBox(root, `Stretcher_Crossbar_${side}`, [0.1, 0.09, 0.8], mats.steel, [side * 0.92, 0.64, 0]);
		for (const depth of [-1, 1]) {
			addBetween(root, `Stretcher_Leg_${side}_${depth}`, [side * 0.92, 0.61, depth * 0.32], [side * 1.02, 0.08, depth * 0.35], 0.055, mats.steel, 8);
		}
		addBetween(root, `Stretcher_Handle_${side}`, [side * 1.24, 0.68, -0.3], [side * 1.42, 0.68, -0.3], 0.045, mats.blackEdge, 8);
	}
	addBox(root, 'Field_Medical_Kit', [0.5, 0.34, 0.42], mats.medicalGreen, [0.28, 0.94, 0.12]);
	addBox(root, 'Field_Kit_Ceramic_Cross_Vertical', [0.12, 0.22, 0.035], mats.medical, [0.28, 0.94, 0.34]);
	addBox(root, 'Field_Kit_Ceramic_Cross_Horizontal', [0.28, 0.09, 0.035], mats.medical, [0.28, 0.94, 0.34]);
	addBox(root, 'Field_Kit_Brass_Latch', [0.13, 0.055, 0.045], mats.gold, [0.28, 0.8, 0.36]);
}

function buildArtilleryRubble(root) {
	addCylinder(root, 'Shell_Scorch_Plate', 1.18, 1.48, 0.07, mats.black, [0, 0.045, 0], [0, 0.08, 0], 10);
	const fragments = [
		[-1.25, 0.25, -0.65, 0.72, 0.36, 0.58, -0.3],
		[-0.55, 0.18, 0.72, 0.62, 0.28, 0.45, 0.42],
		[0.46, 0.22, -0.86, 0.88, 0.3, 0.48, -0.18],
		[1.18, 0.28, 0.44, 0.74, 0.42, 0.6, 0.32],
		[0.08, 0.36, 0.06, 0.68, 0.44, 0.72, 0.12],
	];
	fragments.forEach(([x, y, z, sx, sy, sz, angle], index) => {
		const rock = addMesh(root, `Shell_Broken_Limestone_${index + 1}`, new THREE.DodecahedronGeometry(1, 0), mats.limestone, [x, y, z], [0.08 * index, angle, 0.1 * index]);
		rock.scale.set(sx, sy, sz);
	});
	addBox(root, 'Shell_Split_Column_Shard_A', [0.8, 0.18, 0.3], mats.marble, [-1.45, 0.09, 0.45], [0.08, 0.18, 0.2]);
	addBox(root, 'Shell_Split_Column_Shard_B', [0.66, 0.16, 0.24], mats.marble, [1.38, 0.08, -0.52], [-0.05, -0.22, -0.14]);
	addBox(root, 'Shell_Burnt_Gilt_Fragment', [0.42, 0.055, 0.12], mats.gold, [0.64, 0.08, 1.08], [0, 0.2, 0.16]);
}

function mergeStaticMeshesByMaterial(root) {
	root.updateMatrixWorld(true);
	const geometryByMaterial = new Map();
	root.traverse((object) => {
		if (!object.isMesh) return;
		let geometry = object.geometry.clone();
		if (geometry.index) {
			const nonIndexed = geometry.toNonIndexed();
			geometry.dispose();
			geometry = nonIndexed;
		}
		geometry.applyMatrix4(object.matrixWorld);
		const mat = object.material;
		if (!geometryByMaterial.has(mat)) geometryByMaterial.set(mat, []);
		geometryByMaterial.get(mat).push(geometry);
	});

	const mergedScene = new THREE.Scene();
	mergedScene.name = root.name;
	for (const [mat, geometries] of geometryByMaterial) {
		const mergedGeometry = mergeGeometries(geometries, false);
		for (const geometry of geometries) geometry.dispose();
		if (!mergedGeometry) throw new Error(`Unable to batch geometry for ${mat.name}`);
		const mesh = new THREE.Mesh(mergedGeometry, mat);
		mesh.name = `Static_${mat.name.replaceAll(' ', '_')}`;
		mergedScene.add(mesh);
	}
	return mergedScene;
}

const assets = [
	['solterre_solar_arch.glb', 'SolterreSolarArch', buildSolarArch],
	['bormes_security_console.glb', 'BormesSecurityConsole', buildRoyalConsole],
	['bonalato_targeting_relay.glb', 'BonalatoTargetingRelay', buildBonalatoRelay],
	['bonalato_blast_door_frame.glb', 'BonalatoBlastDoorFrame', buildBlastDoorFrame],
	['solterre_shattered_rosette.glb', 'SolterreShatteredRosette', buildShatteredSolarWindow],
	['seine_floodgate_handwheel.glb', 'SeineFloodgateHandwheel', buildFloodgateWheel],
	['seine_mooring_post.glb', 'SeineMooringPost', buildMooringPost],
	['solterre_banquet_wreckage.glb', 'SolterreBanquetWreckage', buildBanquetWreckage],
	['solterre_field_stretcher.glb', 'SolterreFieldStretcher', buildFieldStretcher],
	['solterre_artillery_rubble.glb', 'SolterreArtilleryRubble', buildArtilleryRubble],
];

await fs.mkdir(outputDir, { recursive: true });
const exporter = new GLTFExporter();
for (const [filename, sceneName, build] of assets) {
	const root = new THREE.Group();
	root.name = sceneName;
	build(root);
	const exportScene = mergeStaticMeshesByMaterial(root);
	const result = await exporter.parseAsync(exportScene, { binary: true, onlyVisible: true });
	const outputPath = path.join(outputDir, filename);
	await fs.writeFile(outputPath, Buffer.from(result));
	console.log(`Wrote ${outputPath} (${Buffer.byteLength(result)} bytes, ${exportScene.children.length} material batches)`);
}
