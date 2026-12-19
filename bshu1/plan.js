import {outline, wallPoints, spots} from './stations.mjs';

function station({id,x,z,angle,screens}) {
    const shape=id===41
        ? `<rect x="-69" y="-6" width="67" height="13" rx="3"/>
           <rect x="2" y="-6" width="67" height="13" rx="3"/>`
        : `<rect x="-27" y="-17" width="54" height="34" rx="3"/>
           <rect x="-11" y="21" width="22" height="19" rx="7" class="seat"/>
           ${(screens===2?[-12,12]:[0]).map(dx=>`<rect x="${dx-10}" y="-11" width="20" height="${screens?6:15}" rx="2" class="monitor"/>`).join('')}`;
    return `<g transform="translate(${x} ${z}) rotate(${-angle*180/Math.PI})" data-place="${id}">${shape}</g>`;
}

// Keep the geometry independent of Three.js, including when its import fails.
export function createPlan(canvas, choose) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.id='flat';
    svg.setAttribute('aria-hidden','true'); // keyboard controls are the shared HTML pins
    svg.innerHTML=`<g>
        <polygon points="${outline.join(' ')}" fill="#7289a3" stroke="#c3d6e8" stroke-width="6"/>
        <path d="M645 472V520M645 669V736M1675 472V736" stroke="#c3d6e8" stroke-width="7"/>
        <polyline points="${wallPoints.join(' ')}" fill="none" stroke="#d7e5f4" stroke-width="9"/>
        <g fill="#4a647e" stroke="#a8bfd3" stroke-width="3">
            <rect x="756" y="580" width="155" height="35" rx="4" transform="rotate(-15 829 600)"/>
            <rect x="1410" y="580" width="165" height="35" rx="4" transform="rotate(16 1494 599)"/>
            ${[[1220,564],[1277,564],[1334,564],[1579,713],[1636,713],[1724,498]].map(([x,y])=>
                `<rect x="${x-27}" y="${y-17}" width="54" height="34" rx="3"/>`).join('')}
        </g>
        <g font-size="32" fill="#dceaf8" stroke="none" text-anchor="middle">
            <text x="1020" y="672">ЭБ 1</text><text x="1290" y="672">ЭБ 2</text>
        </g>
        ${spots.map(station).join('')}
    </g>`;
    canvas.after(svg);
    svg.onclick=e=>{
        const el=e.target.closest('[data-place]');
        if(el)choose(Number(el.dataset.place));
    };
    const group=svg.firstElementChild;
    return {
        resize(width,height) {
            const vertical=width<height;
            const scale=Math.min((width-50)/(vertical?280:1352),(height-86)/(vertical?1352:280));
            const cx=width/2, cy=height/2+14;
            group.setAttribute('transform',`translate(${cx} ${cy}) scale(${scale}) rotate(${vertical?90:0}) translate(-1192 -612)`);
            // Use the same transform for SVG geometry and the HTML leader endpoints.
            const matrix=group.getCTM();
            this.project=(x,z)=>new DOMPoint(x,z).matrixTransform(matrix);
            this.scale=scale*47.25;
        },
        highlight(id) {
            for(const el of svg.querySelectorAll('[data-place]')){
                el.classList.toggle('chosen',Number(el.dataset.place)===id);
            }
        }
    };
}
